import type { Agent, AgentEvent, BgTask, ChatItem } from '@/types/agent';
import { parseContextReport } from '@/utils/contextReport';
import { MEMORY_SAVE_TOOL, VAULT_SAVE_TOOL } from '@/utils/labels';
import { formatTokens } from '@/utils/usage';
import { splitOptions, splitSpeech, withoutTags } from '@/utils/voiceStyle';

let seq = 0;
const LOOP_START = new Set(['ScheduleWakeup', 'CronCreate']);

/** Diz se uma ferramenta liga (true), desliga (false) ou não mexe (null) no looping. */
function loopEffect(name: string, input: Record<string, unknown>): boolean | null {
  if (name === 'ScheduleWakeup') return input.stop === true ? false : true;
  if (name === 'CronDelete') return false;
  return LOOP_START.has(name) ? true : null;
}
/** Tipo da tarefa: o Monitor vigia uma saída; subagentes não têm comando. */
function taskKind(taskType: string, toolName: string | undefined): BgTask['kind'] {
  if (toolName === 'Monitor') return 'monitor';
  if (taskType === 'local_agent') return 'agent';
  return 'shell';
}

/** Como a tarefa terminou, a partir do status do Claude Code. */
function endStatus(status: string): BgTask['status'] {
  if (status === 'failed' || status === 'error') return 'failed';
  if (status === 'killed' || status === 'stopped' || status === 'cancelled') return 'stopped';
  return 'done';
}

/** Cria ou atualiza uma tarefa em segundo plano (completa o comando pela chamada de ferramenta). */
function upsertTask(agent: Agent, tasks: BgTask[], taskId: string, taskType: string, description: string, toolUseId: string | null): BgTask[] {
  const tool = toolUseId ? agent.items.find((it) => it.kind === 'tool' && it.toolUseId === toolUseId) : undefined;
  const input = tool?.kind === 'tool' ? tool.input : {};
  const cmd = typeof input.command === 'string' ? input.command : '';
  const i = tasks.findIndex((t) => t.id === taskId);
  if (i >= 0) {
    const t = tasks[i];
    const next = { ...t, title: t.title || description, cmd: t.cmd || cmd, toolUseId: t.toolUseId ?? toolUseId ?? undefined };
    return next.title === t.title && next.cmd === t.cmd && next.toolUseId === t.toolUseId ? tasks : tasks.map((x, j) => (j === i ? next : x));
  }
  const kind = taskKind(taskType, tool?.kind === 'tool' ? tool.name : undefined);
  return [...tasks, { id: taskId, kind, title: description || cmd, cmd, status: 'running', startedAt: Date.now(), ...(toolUseId ? { toolUseId } : {}) }];
}

const endTasks = (tasks: BgTask[], status: BgTask['status'], which: (t: BgTask) => boolean) =>
  tasks.some((t) => t.status === 'running' && which(t))
    ? tasks.map((t) => (t.status === 'running' && which(t) ? { ...t, status, stopping: false, endedAt: Date.now() } : t))
    : tasks;

/** A mensagem mais antiga que esperava na fila começa a ser respondida: tira o "Na fila" dela. */
function dequeue(items: ChatItem[]): ChatItem[] {
  const i = items.findIndex((it) => it.kind === 'user' && it.queued);
  return i < 0 ? items : items.map((it, j) => (j === i && it.kind === 'user' ? { ...it, queued: false } : it));
}

const dequeueAll = (items: ChatItem[]): ChatItem[] =>
  items.some((it) => it.kind === 'user' && it.queued) ? items.map((it) => (it.kind === 'user' && it.queued ? { ...it, queued: false } : it)) : items;

export const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${seq++}`;

/** Aplica um evento do backend ao estado de um agente (função pura). */
export function reduceAgent(agent: Agent, event: AgentEvent): Agent {
  switch (event.type) {
    case 'started':
      return { ...agent, sessionId: event.sessionId };

    case 'status': {
      const settled = event.status !== 'waitingUser' && event.status !== 'runningTool' && event.status !== 'thinking';
      const changed = event.status !== agent.status || (event.status === 'runningTool' && event.tool !== agent.tool);
      return {
        ...agent,
        statusAt: changed ? Date.now() : agent.statusAt,
        // Turno interrompido ou com erro: a próxima mensagem da fila começa.
        items: event.status === 'paused' || event.status === 'error' ? dequeue(agent.items) : agent.items,
        looping: event.status === 'paused' || event.status === 'error' ? false : agent.looping,
        status: event.status,
        tool: event.status === 'runningTool' ? event.tool : null,
        permission: settled ? null : agent.permission,
        streaming: settled ? '' : agent.streaming,
      };
    }

    case 'assistant': {
      const items = [...agent.items];
      let lastText = agent.lastText;
      let looping = agent.looping;
      for (const b of event.blocks) {
        if (b.kind === 'text') {
          const { display, options } = splitOptions(splitSpeech(b.text).display);
          const shown = withoutTags(display);
          if (!shown) continue;
          items.push({ kind: 'assistant', id: nextId('a'), text: shown, at: Date.now(), ...(options.length ? { options } : {}) });
          lastText = shown;
        } else {
          items.push({ kind: 'tool', id: nextId('t'), toolUseId: b.id, name: b.name, input: b.input, at: Date.now() });
          looping = loopEffect(b.name, b.input) ?? looping;
        }
      }
      return { ...agent, items, lastText, looping, streaming: '' };
    }

    case 'toolResult': {
      const items = agent.items.map((it): ChatItem =>
        it.kind === 'tool' && it.toolUseId === event.toolUseId
          ? { ...it, result: event.content, isError: event.isError }
          : it,
      );
      // Segredo guardado no Cofre: aparece no chat como o "Você escolheu" (o valor nunca chega aqui).
      const tool = agent.items.find((it) => it.kind === 'tool' && it.toolUseId === event.toolUseId);
      if (tool?.kind === 'tool' && tool.name === VAULT_SAVE_TOOL && !event.isError) {
        const name = typeof tool.input.name === 'string' ? tool.input.name : '';
        items.push({ kind: 'decision', id: nextId('d'), at: Date.now(), tone: 'vault', title: 'Segredo guardado no Cofre:', note: name });
      }
      // Memória guardada (a ferramenta responde "Guardada"/"atualizada"; com o registro desligado, nada vira cartão).
      const saved = typeof event.content === 'string' && /Guardada|atualizada/.test(event.content);
      if (tool?.kind === 'tool' && tool.name === MEMORY_SAVE_TOOL && !event.isError && saved) {
        const text = typeof tool.input.text === 'string' ? tool.input.text : '';
        items.push({ kind: 'decision', id: nextId('d'), at: Date.now(), tone: 'memory', title: 'Memória guardada:', note: text });
      }
      return { ...agent, items };
    }

    case 'permission':
      return {
        ...agent,
        permission: {
          requestId: event.requestId,
          toolName: event.toolName,
          input: event.input,
          description: event.description,
          canRemember: Array.isArray(event.suggestions) && event.suggestions.length > 0,
        },
      };

    case 'compacted':
      return {
        ...agent,
        compacting: false,
        contextUsed: event.postTokens,
        items: [
          ...agent.items,
          { kind: 'notice', id: nextId('n'), at: Date.now(), text: `Conversa compactada: de ${formatTokens(event.preTokens)} para ${formatTokens(event.postTokens)} tokens.` },
        ],
      };

    case 'contextReport':
    {
      // O relatório traz a janela real do modelo (ex.: 1M): o anel do cabeçalho passa a usar a mesma.
      const total = parseContextReport(event.text)?.total ?? 0;
      return { ...agent, contextReport: { text: event.text, at: Date.now() }, contextLoading: false, contextWindow: total > 0 ? total : agent.contextWindow };
    }

    case 'cleared':
      return { ...agent, sessionId: null, items: [], streaming: '', lastText: '', contextUsed: 0, tool: null, permission: null, looping: false };

    case 'restarted':
      return { ...agent, vault: { state: 'ok', detail: null }, items: dequeueAll(agent.items), statusAt: Date.now(), tasks: endTasks(agent.tasks, 'stopped', () => true), alive: true, status: 'idle', sessionId: null, contextUsed: 0, costUsd: 0, streaming: '', tool: null, permission: null, looping: false, compacting: false, contextLoading: false };

    case 'turnDone':
      return { ...agent, items: dequeue(agent.items), compacting: false, streaming: '', lastText: withoutTags(splitOptions(splitSpeech(event.text).display).display) || agent.lastText };

    case 'error':
      return {
        ...agent,
        compacting: false,
        contextLoading: false,
        streaming: '',
        items: [...agent.items, { kind: 'error', id: nextId('e'), text: event.message, at: Date.now() }],
      };

    case 'textDelta':
      return { ...agent, streaming: agent.streaming + event.text };

    case 'context':
      return { ...agent, contextUsed: event.used };

    case 'turnUsage':
      return {
        ...agent,
        totalTokens: agent.totalTokens + event.tokens,
        contextWindow: event.contextWindow ?? agent.contextWindow,
        costUsd: event.costUsd ?? agent.costUsd,
      };

    case 'rateLimits':
      return agent;

    case 'taskStarted':
      return { ...agent, tasks: upsertTask(agent, agent.tasks, event.taskId, event.taskType, event.description, event.toolUseId) };

    case 'backgroundTasks': {
      let tasks = agent.tasks;
      for (const t of event.tasks) tasks = upsertTask(agent, tasks, t.taskId, t.taskType, t.description, null);
      // A que saiu da lista terminou (o motivo, se vier, chega no `taskEnded`).
      const live = new Set(event.tasks.map((t) => t.taskId));
      tasks = endTasks(tasks, 'done', (t) => !live.has(t.id));
      return tasks === agent.tasks ? agent : { ...agent, tasks };
    }

    case 'taskEnded': {
      const status = endStatus(event.status);
      const tasks = agent.tasks.map((t) => {
        if (t.id !== event.taskId) return t;
        // Pedido de parar: termina como "parada", mesmo que o Claude Code diga outra coisa.
        const s = t.stopping ? 'stopped' : status;
        return t.status === 'running' ? { ...t, status: s, stopping: false, endedAt: Date.now() } : { ...t, status: t.status === 'done' ? s : t.status };
      });
      return { ...agent, tasks };
    }

    case 'vault':
      return { ...agent, vault: { state: event.state, detail: event.detail } };

    case 'exited':
      return { ...agent, items: dequeueAll(agent.items), statusAt: Date.now(), tasks: endTasks(agent.tasks, 'stopped', () => true), compacting: false, contextLoading: false, streaming: '', alive: false, tool: null, permission: null, looping: false };
  }
}
