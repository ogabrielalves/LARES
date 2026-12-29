import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Agent, AgentConfig, AgentEnvelope, ChatItem, Decision, Instructions, ScheduleInfo, TalkMsg } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { isBusy } from '@/utils/labels';
import { nextId, reduceAgent } from './agentReducer';
import { newAgent } from './newAgent';

type AgentsState = {
  agents: Record<string, Agent>;
  order: string[];
  addAgent: (id: string, config: AgentConfig) => void;
  /** Traz de volta os agentes guardados da última vez (antes dos criados agora). */
  restoreAgents: (list: Agent[]) => void;
  /** A conversa não pôde ser retomada: avisa no chat e zera o que era da sessão antiga. */
  forgetSession: (id: string) => void;
  /** Guarda (ou, com `null`, descarta) o resumo a entregar ao novo cérebro. */
  setHandoff: (id: string, handoff: string | null) => void;
  /** Escreve um aviso no chat (não vai para o agente). */
  addNotice: (id: string, text: string) => void;
  removeAgent: (id: string) => void;
  applyEvent: (e: AgentEnvelope) => void;
  pushUser: (ids: string[], text: string, files?: string[], hidden?: boolean) => void;
  /** Cartão de agendamento no chat: criado ou alerta de que chegou a hora. */
  recordSchedule: (id: string, phase: 'created' | 'alert', info: ScheduleInfo) => void;
  /** Pergunta paralela (/btw): entra no chat como "respondendo" e devolve o id do item. */
  addBtw: (id: string, q: string) => string;
  resolveBtw: (id: string, itemId: string, state: 'done' | 'error', a: string) => void;
  /** Uma mensagem de um agente para outro: entra no bloco de conversa dos dois chats. */
  recordTalk: (fromId: string, toId: string, text: string, files?: string[]) => void;
  /** Pausa ou retoma a conversa entre dois agentes (vale para os dois lados). */
  setTalkPaused: (a: string, b: string, paused: boolean) => void;
  clearPermission: (id: string) => void;
  /** Guarda no chat como você respondeu a um pedido do agente. */
  addDecision: (id: string, d: Decision) => void;
  setInstructions: (id: string, p: Instructions | null) => void;
  setVoice: (id: string, patch: Partial<Agent['voice']>) => void;
  setConfig: (id: string, patch: Partial<Pick<AgentConfig, 'engine' | 'name' | 'title' | 'description' | 'model' | 'effort' | 'screenControl' | 'disabledSkills' | 'permissionMode' | 'reader'>>) => void;
  restoreSession: (id: string, kept: Pick<Agent, 'sessionId' | 'contextUsed' | 'costUsd'>) => void;
  setCompacting: (id: string, compacting: boolean) => void;
  setContextLoading: (id: string, loading: boolean) => void;
  /** Você pediu para parar a tarefa: mostra "Parando…" até o Claude Code confirmar. */
  markTaskStopping: (id: string, taskId: string, stopping: boolean) => void;
  /** Tira da lista uma tarefa que já terminou. */
  dismissTask: (id: string, taskId: string) => void;
};

export const useAgentsStore = create<AgentsState>((set) => ({
  agents: {},
  order: [],
  addAgent: (id, config) =>
    set((s) => ({
      agents: { ...s.agents, [id]: newAgent(id, config) },
      order: [...s.order, id],
    })),

  restoreAgents: (list) =>
    set((s) => {
      const added = list.filter((a) => !s.agents[a.id]);
      return {
        agents: { ...s.agents, ...Object.fromEntries(added.map((a) => [a.id, a])) },
        order: [...added.map((a) => a.id), ...s.order],
      };
    }),

  forgetSession: (id) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      const text = 'O Claude Code não tem mais a memória desta conversa. O histórico continua aqui, mas ele começa do zero.';
      const items: Agent['items'] = [...a.items, { kind: 'notice', id: nextId('n'), at: Date.now(), text }];
      return { agents: { ...s.agents, [id]: { ...a, sessionId: null, contextUsed: 0, costUsd: 0, items } } };
    }),

  setHandoff: (id, handoff) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, handoff } } };
    }),

  addNotice: (id, text) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, items: [...a.items, { kind: 'notice', id: nextId('n'), at: Date.now(), text }] } } };
    }),

  removeAgent: (id) =>
    set((s) => {
      const { [id]: _removed, ...rest } = s.agents;
      return { agents: rest, order: s.order.filter((x) => x !== id) };
    }),

  applyEvent: ({ agentId, event }) =>
    set((s) => {
      const agent = s.agents[agentId];
      if (!agent) return s;
      return { agents: { ...s.agents, [agentId]: reduceAgent(agent, event) } };
    }),

  addBtw: (id, q) => {
    const itemId = nextId('b');
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, items: [...a.items, { kind: 'btw', id: itemId, q, a: '', state: 'pending', at: Date.now() }] } } };
    });
    return itemId;
  },

  resolveBtw: (id, itemId, state, answer) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      const items = a.items.map((it) => (it.kind === 'btw' && it.id === itemId ? { ...it, state, a: answer } : it));
      return { agents: { ...s.agents, [id]: { ...a, items } } };
    }),

  recordSchedule: (id, phase, info) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, items: [...a.items, { kind: 'schedule', id: nextId('s'), phase, info, at: Date.now() }] } } };
    }),

  pushUser: (ids, text, files = [], hidden = false) =>
    set((s) => {
      const agents = { ...s.agents };
      for (const id of ids) {
        const a = agents[id];
        if (!a) continue;
        // Mandada com o agente ocupado: o Claude Code a guarda e responde quando terminar a atual.
        const queued = isBusy(a.status);
        agents[id] = {
          ...a,
          task: text || files.map(fileBaseName).join(', '),
          items: [...a.items, { kind: 'user', id: nextId('u'), text, files, at: Date.now(), ...(queued ? { queued } : {}), ...(hidden ? { hidden } : {}) }],
        };
      }
      return { agents };
    }),

  recordTalk: (fromId, toId, text, files = []) =>
    set((s) => {
      const from = s.agents[fromId];
      const to = s.agents[toId];
      if (!from || !to) return s;
      const at = Date.now();
      const add = (a: Agent, peer: Agent, mine: boolean): Agent => {
        const msg: TalkMsg = { id: nextId('m'), mine, text, at, ...(files.length ? { files } : {}) };
        const info = { id: peer.id, name: peer.config.name, accessory: peer.config.accessory, color: peer.config.color };
        // Continua o bloco aberto com este agente (o que veio depois da sua última mensagem abre outro).
        let idx = -1;
        for (let i = a.items.length - 1; i >= 0; i--) {
          const it = a.items[i];
          if (it.kind === 'user') break;
          if (it.kind === 'talk' && it.peer.id === peer.id) {
            idx = i;
            break;
          }
        }
        const items = a.items.slice();
        const cur = idx >= 0 ? items[idx] : null;
        if (cur && cur.kind === 'talk') items[idx] = { ...cur, peer: info, msgs: [...cur.msgs, msg], at };
        else items.push({ kind: 'talk', id: nextId('t'), peer: info, msgs: [msg], at });
        return { ...a, items };
      };
      return { agents: { ...s.agents, [fromId]: add(from, to, true), [toId]: add(to, from, false) } };
    }),

  setTalkPaused: (idA, idB, paused) =>
    set((s) => {
      const mark = (a: Agent | undefined, peerId: string): Agent | undefined => {
        if (!a) return a;
        let idx = -1;
        for (let i = a.items.length - 1; i >= 0; i--) {
          const it = a.items[i];
          if (it.kind === 'talk' && it.peer.id === peerId) {
            idx = i;
            break;
          }
        }
        if (idx < 0) return a;
        const items = a.items.slice();
        items[idx] = { ...(items[idx] as Extract<ChatItem, { kind: 'talk' }>), paused };
        return { ...a, items };
      };
      const a = mark(s.agents[idA], idB);
      const b = mark(s.agents[idB], idA);
      return { agents: { ...s.agents, ...(a ? { [idA]: a } : {}), ...(b ? { [idB]: b } : {}) } };
    }),

  clearPermission: (id) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, permission: null } } };
    }),

  addDecision: (id, d) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, items: [...a.items, { kind: 'decision', id: nextId('d'), at: Date.now(), ...d }] } } };
    }),

  setInstructions: (id, instructions) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, instructions } } };
    }),

  setVoice: (id, patch) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, voice: { ...a.voice, ...patch } } } };
    }),

  setConfig: (id, patch) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, config: { ...a.config, ...patch } } } };
    }),

  restoreSession: (id, kept) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, ...kept } } };
    }),

  setCompacting: (id, compacting) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, compacting } } };
    }),

  setContextLoading: (id, contextLoading) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, contextLoading } } };
    }),

  markTaskStopping: (id, taskId, stopping) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      const tasks = a.tasks.map((t) => (t.id === taskId && t.status === 'running' ? { ...t, stopping } : t));
      return { agents: { ...s.agents, [id]: { ...a, tasks } } };
    }),

  dismissTask: (id, taskId) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, tasks: a.tasks.filter((t) => t.id !== taskId || t.status === 'running') } } };
    }),
}));

const selectAgentList = (s: AgentsState): Agent[] =>
  s.order.map((id) => s.agents[id]).filter(Boolean);

/** Lista de agentes na ordem de criação (useShallow evita re-render infinito). */
export const useAgentList = () => useAgentsStore(useShallow(selectAgentList));
