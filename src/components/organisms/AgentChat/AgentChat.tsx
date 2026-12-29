import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { READ_TOOL } from '@/utils/reader';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import { FolderGlyph } from '@/components/atoms/FolderGlyph';
import { CodeCard } from '@/components/molecules/CodeCard';
import { EngineIcon, engineName } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { LoopTag } from '@/components/atoms/LoopTag';
import { CopyButton } from '@/components/molecules/CopyButton';
import { ReloadButton } from '@/components/molecules/ReloadButton';
import { StatusPill } from '@/components/molecules/StatusPill';
import { Markdown, splitCode } from '@/components/molecules/Markdown';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import { Bot } from '@/components/organisms/Bot';
import { splitQuote } from '@/utils/quote';
import { ChatComposer } from '@/components/organisms/ChatComposer';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentStatus } from '@/hooks/useAgentStatus';
import { useStickToBottom } from '@/hooks/useStickToBottom';
import { stopSpeech } from '@/services/speaker';
import { voiceKeyReady } from '@/services/voice';
import { useAgentsStore } from '@/stores/agentsStore';
import { useFoldersStore } from '@/stores/foldersStore';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent, ChatItem } from '@/types/agent';
import { supportsBtw } from '@/utils/agentState';
import { clock, dayLabel } from '@/utils/chat';
import { fileBaseName } from '@/utils/attachments';
import { folderName, isBusy, summarizeTool, toolName } from '@/utils/labels';
import { contextColor, toPct } from '@/utils/usage';
import { liveDisplay } from '@/utils/voiceStyle';
import { AgentMenu } from './AgentMenu';
import { ProcessCard, ProcessTray } from './ProcessTray';
import { ScheduleBlock } from './ScheduleBlock';
import { TalkBlock } from './TalkBlock';
import { VaultBanner } from './VaultBanner';
import {
  DecisionRow,
  DiffCard,
  DiffPreview,
  editStats,
  shortPath,
  EDIT_TOOLS,
  ErrorCard,
  FilesCard,
  generatedFiles,
  isDeliverable,
  HIDDEN_TOOLS,
  MessageActions,
  PermissionCard,
  PlanApprovalCard,
  PlanCard,
  QuestionCard,
  QuickReplies,
  type GeneratedFile,
} from './Interactions';
import { ReadingCard } from './ReadingCard';
import styles from './AgentChat.module.css';

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;
type DecisionItem = Extract<ChatItem, { kind: 'decision' }>;
/**
 * Estado de um passo da Atividade:
 * run = rodando agora; wait = esperando sua permissão; ok/err = terminou; done = o agente já seguiu
 * em frente sem mandar o resultado; none = a tarefa acabou (pausa/erro) sem resultado.
 */
type StepState = 'run' | 'wait' | 'ok' | 'err' | 'done' | 'none';
type Step = { tool: ToolItem; state: StepState };

type Block =
  | { t: 'text'; key: string; text: string; options?: string[] }
  | { t: 'steps'; key: string; tools: Step[] }
  | { t: 'plan'; key: string; tool: ToolItem }
  | { t: 'reading'; key: string; tool: ToolItem; running: boolean }
  | { t: 'decision'; key: string; item: DecisionItem }
  | { t: 'files'; key: string; files: GeneratedFile[] }
  | { t: 'permission'; key: string }
  | { t: 'proc'; key: string; taskId: string }
  | { t: 'live'; key: string; text: string };

type AgentRow = { t: 'agent'; key: string; at?: number; blocks: Block[]; tools: ToolItem[] };
type Row =
  | { t: 'day'; key: string; label: string }
  | { t: 'new'; key: string }
  | { t: 'user'; key: string; text: string; files: string[]; at?: number; read: boolean; queued: boolean }
  | { t: 'btw'; key: string; q: string; a: string; state: 'pending' | 'done' | 'error' }
  | { t: 'notice'; key: string; text: string }
  | { t: 'talk'; key: string; item: Extract<ChatItem, { kind: 'talk' }> }
  | { t: 'schedule'; key: string; item: Extract<ChatItem, { kind: 'schedule' }> }
  | { t: 'error'; key: string; text: string }
  | AgentRow
  | { t: 'typing'; key: string };

/** Agrupa os itens do chat como num mensageiro: respostas seguidas viram um bloco só, e cada interação vira seu cartão. */
function buildRows(agent: Agent, newFrom: number | null, from = 0): Row[] {
  const rows: Row[] = [];
  const items = agent.items;
  const hasNew = newFrom !== null && newFrom > from && items.slice(newFrom).some((it) => it.kind === 'assistant');
  let lastDay = '';
  let group: AgentRow | null = null;
  const busy = isBusy(agent.status);
  /** Trabalhando agora (pensando ou usando uma ferramenta); esperando você não conta. */
  const working = agent.status === 'thinking' || agent.status === 'runningTool';
  // Só o plano mais recente aparece (cada atualização do TodoWrite substitui a anterior).
  let lastPlan = '';
  for (let i = items.length - 1; i >= from && !lastPlan; i--) {
    const it = items[i];
    if (it.kind === 'tool' && it.name === 'TodoWrite') lastPlan = it.id;
  }

  // Calculado de trás para frente (uma passada só): o que vem depois de cada item.
  // movedOn[i] = depois de i já veio texto, erro, decisão, você, ou resultado de ferramenta; answered[i] = veio algo que não é seu.
  const n = items.length;
  const movedOn: boolean[] = new Array(n + 1).fill(false);
  const answered: boolean[] = new Array(n + 1).fill(false);
  for (let i = n - 1; i >= from; i--) {
    const x = items[i];
    if (x.kind === 'btw') {
      movedOn[i] = movedOn[i + 1];
      answered[i] = answered[i + 1];
      continue;
    }
    movedOn[i] = movedOn[i + 1] || x.kind === 'assistant' || x.kind === 'user' || x.kind === 'error' || x.kind === 'decision' || (x.kind === 'tool' && x.result !== undefined);
    answered[i] = answered[i + 1] || x.kind !== 'user';
  }

  const agentGroup = (it: ChatItem): AgentRow => {
    if (!group) {
      group = { t: 'agent', key: `g-${it.id}`, at: it.at, blocks: [], tools: [] };
      rows.push(group);
    }
    return group;
  };

  for (let i = from; i < n; i++) {
    const it = items[i];
    if (it.at) {
      const day = dayLabel(it.at);
      if (day !== lastDay) {
        rows.push({ t: 'day', key: `d-${it.id}`, label: day });
        lastDay = day;
        group = null;
      }
    }
    if (hasNew && i === newFrom) {
      rows.push({ t: 'new', key: 'new' });
      group = null;
    }
    switch (it.kind) {
      case 'schedule':
        rows.push({ t: 'schedule', key: it.id, item: it });
        group = null;
        break;
      case 'user': {
        if (it.hidden) break;
        const answeredNow = busy || answered[i + 1];
        rows.push({ t: 'user', key: it.id, text: it.text, files: it.files ?? [], at: it.at, read: answeredNow && !it.queued, queued: !!it.queued });
        group = null;
        break;
      }
      case 'btw':
        rows.push({ t: 'btw', key: it.id, q: it.q, a: it.a, state: it.state });
        group = null;
        break;
      case 'talk':
        rows.push({ t: 'talk', key: it.id, item: it });
        group = null;
        break;
      case 'notice':
        rows.push({ t: 'notice', key: it.id, text: it.text });
        group = null;
        break;
      case 'error':
        rows.push({ t: 'error', key: it.id, text: it.text });
        group = null;
        break;
      case 'decision':
        agentGroup(it).blocks.push({ t: 'decision', key: it.id, item: it });
        break;
      case 'assistant':
        agentGroup(it).blocks.push({ t: 'text', key: it.id, text: it.text, options: it.options });
        break;
      case 'tool': {
        const g = agentGroup(it);
        g.tools.push(it);
        const task = agent.tasks.find((t) => t.toolUseId === it.toolUseId && t.kind !== 'agent');
        if (it.name === 'TodoWrite') {
          if (it.id === lastPlan) g.blocks.push({ t: 'plan', key: it.id, tool: it });
        } else if (it.name === READ_TOOL) {
          g.blocks.push({ t: 'reading', key: it.id, tool: it, running: it.result === undefined && !movedOn[i + 1] && working });
        } else if (!HIDDEN_TOOLS.has(it.name)) {
          // Arquivo para entregar (PDF, TXT, imagem...) vai para "Arquivos gerados"; a edição que espera sua permissão
          // aparece no cartão pendente (com Aplicar/Rejeitar). O resto é uma linha na Atividade.
          const savedFile = it.name === 'Write' && it.result !== undefined && !it.isError && isDeliverable(String(it.input.file_path ?? ''));
          const awaiting =
            !!agent.permission && it.result === undefined && agent.permission.toolName === it.name && agent.permission.input.file_path === it.input.file_path;
          if (savedFile || awaiting) break;
          // Só gira enquanto ele trabalha de verdade nisso: se já veio algo depois (texto, outra
          // ferramenta com resultado...), este passo terminou mesmo sem o resultado ter chegado.
          const state: StepState =
            it.result !== undefined ? (it.isError ? 'err' : 'ok') : movedOn[i + 1] ? 'done' : agent.status === 'waitingUser' ? 'wait' : working ? 'run' : 'none';
          const prev = g.blocks[g.blocks.length - 1];
          if (prev?.t === 'steps') prev.tools.push({ tool: it, state });
          else g.blocks.push({ t: 'steps', key: it.id, tools: [{ tool: it, state }] });
        }
        if (task) g.blocks.push({ t: 'proc', key: `proc-${task.id}`, taskId: task.id });
        break;
      }
    }
  }

  // Arquivos que o agente criou em cada bloco de respostas (quando ele já terminou aquele bloco).
  const agentRows = rows.filter((r): r is AgentRow => r.t === 'agent');
  agentRows.forEach((r, i) => {
    const finished = i < agentRows.length - 1 || !busy;
    const files = finished ? generatedFiles(r.tools) : [];
    if (files.length) r.blocks.push({ t: 'files', key: `f-${r.key}`, files });
  });

  const live = liveDisplay(agent.streaming);
  const tail = (): AgentRow => {
    const last = rows[rows.length - 1];
    if (last?.t === 'agent') return last;
    const g: AgentRow = { t: 'agent', key: 'g-tail', at: Date.now(), blocks: [], tools: [] };
    rows.push(g);
    return g;
  };
  if (agent.permission) tail().blocks.push({ t: 'permission', key: `p-${agent.permission.requestId}` });
  if (live) tail().blocks.push({ t: 'live', key: 'live', text: live });
  else if ((agent.status === 'thinking' || agent.status === 'runningTool') && !agent.permission) rows.push({ t: 'typing', key: 'typing' });
  return rows;
}

/** Quantos itens o chat mostra ao abrir e quantos a mais a cada "Ver mensagens anteriores". */
const PAGE = 60;

/** Dica do botão: quantas mensagens vêm no próximo lote e de que dia ("12 mensagens de ontem"). */
function olderHint(items: ChatItem[], from: number): string {
  const chunk = items.slice(Math.max(0, from - PAGE), from);
  const n = chunk.filter((it) => it.kind === 'assistant' || (it.kind === 'user' && !it.hidden)).length;
  if (!n) return '';
  const days = new Set(chunk.flatMap((it) => (it.at ? [dayLabel(it.at)] : [])));
  const word = n === 1 ? 'mensagem' : 'mensagens';
  if (days.size !== 1) return `${n} ${word}`;
  const [d] = days;
  return `${n} ${word} de ${d === 'Hoje' || d === 'Ontem' ? d.toLowerCase() : d}`;
}

/** Última mensagem que você mandou (para "Tentar de novo" e "Gerar de novo"). */
function lastUserMessage(agent: Agent): { text: string; files: string[] } | null {
  for (let i = agent.items.length - 1; i >= 0; i--) {
    const it = agent.items[i];
    if (it.kind === 'user') return { text: it.text, files: it.files ?? [] };
  }
  return null;
}

/** Estado do agente no cabeçalho (um dos 13), no mesmo lugar e sem pular o layout. */
function HeaderStatus({ agent }: { agent: Agent }) {
  const { kind, text } = useAgentStatus(agent);
  return <StatusPill kind={kind} text={text} size="sm" />;
}

function ContextRing({ pct }: { pct: number }) {
  const circ = 2 * Math.PI * 9;
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="var(--border)" strokeWidth="3" />
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke={contextColor(pct)}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={`${((circ * pct) / 100).toFixed(2)} ${circ.toFixed(2)}`}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case 'run':
      return <span className={styles.stepRun} aria-label="Rodando" />;
    case 'wait':
      return (
        <span className={styles.stepWait} aria-label="Esperando você">
          <Icon name="bell" size={14} strokeWidth={2.2} />
        </span>
      );
    case 'err':
      return (
        <span className={styles.stepErr} aria-label="Erro">
          <Icon name="alert" size={15} />
        </span>
      );
    case 'none':
      return (
        <span className={styles.stepNone} aria-label="Sem resultado">
          –
        </span>
      );
    default:
      return (
        <span className={styles.stepOk} aria-label="Concluído">
          <Icon name="check" size={15} strokeWidth={2.8} />
        </span>
      );
  }
}

/** Atividade do agente: fica recolhida numa linha (o passo atual); abre a lista se você clicar. */
const Steps = memo(function Steps({ tools, project }: { tools: Step[]; project: string }) {
  const current = tools.find((s) => s.state === 'run' || s.state === 'wait') ?? tools[tools.length - 1];
  const errors = tools.filter((s) => s.state === 'err').length;
  const label = (s: Step) => `${toolName(s.tool.name)} ${shortPath(summarizeTool(s.tool.name, s.tool.input), project)}`.trim();
  return (
    <details className={styles.steps}>
      <summary className={styles.stepsHead}>
        <Icon name="chevron" size={13} style={{ flex: 'none' }} />
        <span className={styles.stepsKicker}>Atividade</span>
        <span className={styles.stepsCount}>
          {tools.length} {tools.length === 1 ? 'passo' : 'passos'}
        </span>
        {errors > 0 && (
          <span className={styles.stepsErr}>
            {errors} {errors === 1 ? 'erro' : 'erros'}
          </span>
        )}
        <span className={styles.stepsNow}>
          <StepIcon key={current.state} state={current.state} />
          <span className={styles.stepsNowText}>{label(current)}</span>
        </span>
      </summary>
      <ul className={styles.stepList}>
        {tools.map(({ tool: tl, state }) => {
          const isEdit = EDIT_TOOLS.has(tl.name);
          const summary = shortPath(summarizeTool(tl.name, tl.input), project);
          const stats = isEdit ? editStats(tl.name, tl.input) : null;
          const canOpen = isEdit || tl.result !== undefined;
          return (
            <li key={tl.id}>
              <details className={styles.step}>
                <summary className={styles.stepSum}>
                  <StepIcon key={state} state={state} />
                  <span className={styles.stepKind}>{toolName(tl.name)}</span>
                  <span className={`${styles.stepText} selectable`}>{summary}</span>
                  {stats && (
                    <span className={styles.stepStats}>
                      <span className={styles.statAdd}>+{stats.add}</span> <span className={styles.statDel}>−{stats.del}</span>
                    </span>
                  )}
                  {canOpen && <Icon name="chevron" size={13} style={{ marginLeft: stats ? 0 : 'auto', flex: 'none' }} />}
                </summary>
                {canOpen && (
                  <div className={styles.stepResult}>
                    {isEdit ? (
                      <>
                        <DiffPreview tool={tl.name} input={tl.input} />
                        {tl.isError && tl.result && <CodeBlock code={tl.result} maxHeight={120} />}
                      </>
                    ) : (
                      <CodeBlock code={tl.result || '(sem saída)'} maxHeight={220} />
                    )}
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </details>
  );
}, (a, b) => a.project === b.project && a.tools.length === b.tools.length && a.tools.every((s, i) => s.tool === b.tools[i].tool && s.state === b.tools[i].state));

/** A pasta em que o agente está organizado, se estiver em alguma. */
function AgentFolder({ agentId }: { agentId: string }) {
  const folder = useFoldersStore((s) => s.folders.find((f) => f.id === s.of[agentId]));
  if (!folder) return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      <span className={styles.agentFolder} data-folder-hue={folder.color} title={`Pasta: ${folder.name}`}>
        <FolderGlyph size={12} />
        {folder.name}
      </span>
    </>
  );
}

type AgentChatProps = {
  id: string;
  /** Tela cheia (sem a lista ao lado): mostra os botões da janela e o voltar. */
  solo?: boolean;
  onBack?: () => void;
};

/** Conversa com um agente, no estilo mensageiro (tela de Agentes e conversa aberta). */
export function AgentChat({ id, solo = false, onBack }: AgentChatProps) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const openModal = useUiStore((s) => s.openModal);
  const markSeen = useUiStore((s) => s.markSeen);
  const speaking = useSpeechStore((s) => s.speakingId === id);
  const modal = useUiStore((s) => s.modal);
  const { sendTo, pause, askBtw, interruptAndSend } = useAgentActions();
  const [hasVoiceKey, setHasVoiceKey] = useState<boolean | null>(null);
  const voiceOn = agent?.voice.enabled ?? false;

  // Confere a chave do Fish Audio ao ligar a voz e sempre que um modal fecha (pode ter sido Configurações).
  useEffect(() => {
    if (!voiceOn || modal) return;
    void voiceKeyReady().then(setHasVoiceKey).catch(() => setHasVoiceKey(false));
  }, [voiceOn, modal]);
  const [trayOpen, setTrayOpen] = useState(false);

  // Onde começam as mensagens novas: foto do "visto" no momento em que a conversa abre
  // (quem usa remonta o chat com key={id} ao trocar de agente).
  const [newFrom] = useState<number | null>(() => useUiStore.getState().seen[id] ?? null);

  const count = agent?.items.length ?? 0;
  useEffect(() => {
    markSeen(id, count);
  }, [id, count, markSeen]);

  // Só as mensagens recentes vão para a tela; as antigas entram com "Ver mensagens anteriores".
  // O início fica fixo ao chegar mensagem nova (não "anda" enquanto você lê).
  const [from, setFrom] = useState(() => Math.max(0, count - PAGE));
  const [loadedOlder, setLoadedOlder] = useState(false);
  const [loadingOlder, startOlder] = useTransition();
  const scrollRef = useRef<HTMLDivElement>(null);
  const keepFromBottom = useRef<number | null>(null);
  // Acompanha o que o agente escreve, sem puxar quem subiu para ler.
  const { onScroll, onWheel, follow } = useStickToBottom(scrollRef, [id, count, agent?.permission, agent?.status, agent?.streaming.length]);
  // Mensagem sua (ou /btw) sempre leva ao fim. Vem antes da rolagem no próximo desenho.
  const tail = agent?.items[agent.items.length - 1];
  const mine = (tail?.kind === 'user' && !tail.hidden) || tail?.kind === 'btw' ? tail.id : null;
  const seenMine = useRef(mine);
  if (mine !== seenMine.current) {
    seenMine.current = mine;
    if (mine) follow();
  }
  const start = Math.min(from, count);
  useEffect(() => {
    if (count < from) setFrom(0); // conversa limpa
  }, [count, from]);
  const loadOlder = () => {
    const el = scrollRef.current;
    if (el) keepFromBottom.current = el.scrollHeight - el.scrollTop;
    setLoadedOlder(true);
    startOlder(() => setFrom((f) => Math.max(0, Math.min(f, count) - PAGE)));
  };
  // Mantém na tela a mesma mensagem que você via antes de as anteriores entrarem em cima.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || keepFromBottom.current === null) return;
    el.scrollTop = el.scrollHeight - keepFromBottom.current;
    keepFromBottom.current = null;
  }, [from]);

  const rows = useMemo(() => (agent ? buildRows(agent, newFrom, start) : []), [agent, newFrom, start]);
  const lastAgentKey = useMemo(() => {
    const last = rows[rows.length - 1];
    return last?.t === 'agent' ? last.key : null;
  }, [rows]);
  const quickOptions = useMemo(() => {
    const last = rows[rows.length - 1];
    if (last?.t !== 'agent') return [];
    const lastText = [...last.blocks].reverse().find((b) => b.t === 'text');
    return lastText?.t === 'text' ? (lastText.options ?? []) : [];
  }, [rows]);

  if (!agent) return null;
  const { config, status } = agent;
  const busy = isBusy(status);
  const pct = toPct(agent.contextUsed / agent.contextWindow);
  const engine = config.engine ?? 'claude';
  const runningTasks = agent.tasks.filter((t) => t.status === 'running').length;

  const avatar = (size: number) => <Bot color={config.color} accessory={config.accessory} size={size} round label="" />;
  const last = lastUserMessage(agent);
  const canResend = agent.alive && !busy && !agent.permission && !!last;
  const resend = () => {
    if (last && canResend) void sendTo([id], last.text, last.files);
  };

  /** Cartão do pedido pendente, conforme o tipo: pergunta, plano, edição de arquivo ou permissão. */
  const pendingCard = () => {
    const p = agent.permission;
    if (!p) return null;
    if (p.toolName === 'AskUserQuestion') return <QuestionCard agentId={id} permission={p} />;
    if (p.toolName === 'ExitPlanMode') return <PlanApprovalCard agentId={id} permission={p} />;
    if (EDIT_TOOLS.has(p.toolName)) return <DiffCard tool={p.toolName} input={p.input} project={config.projectPath} pending={{ agentId: id, permission: p }} />;
    return <PermissionCard agentId={id} name={config.name} permission={p} project={config.projectPath} />;
  };

  return (
    <main className={styles.main} data-hue={config.color} data-agent-id={id}>
      <header className={styles.header} data-tauri-drag-region>
        {solo && (
          <div className={styles.soloLead}>
            <TrafficLights />
            {onBack && (
              <button type="button" className={styles.square} aria-label="Voltar para os agentes" title="Voltar para os agentes" onClick={onBack}>
                <Icon name="back" size={18} />
              </button>
            )}
          </div>
        )}
        <div className={styles.who}>
          <div className={styles.avatarWrap}>
            {avatar(42)}
            <span className={styles.engine} role="img" aria-label={`Programa: ${engineName(engine)}`} title={engineName(engine)}>
              <EngineIcon engine={engine} size={12} />
            </span>
          </div>
          <div className={styles.whoText}>
            <div className={styles.nameRow}>
              <h1 className={styles.name}>{config.name}</h1>
              {config.title && <span className={styles.agentTitle} title={config.title}>{config.title}</span>}
              {agent.instructions && (
                <button
                  type="button"
                  className={styles.instrBadge}
                  title={`Instruções: ${agent.instructions.name}`}
                  aria-label={`Tem instruções: ${agent.instructions.name}. Abrir configurações.`}
                  onClick={() => openModal({ name: 'claudeSettings', id, tab: 'instr' })}
                >
                  <Icon name="sparkles" size={13} fill="currentColor" stroke="none" />
                </button>
              )}
              {agent.looping && <LoopTag />}
            </div>
            <div className={styles.statusLine}>
              <HeaderStatus agent={agent} />
              <span aria-hidden="true">·</span>
              <span className={styles.project} title={config.projectPath}>{folderName(config.projectPath)}</span>
              <AgentFolder agentId={id} />
            </div>
          </div>
        </div>
        <div className={styles.actions}>
          {runningTasks > 0 && (
            <button
              type="button"
              className={styles.runningPill}
              aria-label={`${runningTasks} ${runningTasks === 1 ? 'processo rodando' : 'processos rodando'} em segundo plano. ${trayOpen ? 'Recolher' : 'Ver'} lista`}
              aria-expanded={trayOpen}
              onClick={() => setTrayOpen((o) => !o)}
            >
              <span className={`${styles.runningDot} ${styles.live}`} aria-hidden="true" />
              {runningTasks} rodando
            </button>
          )}
          {agent.permission && (
            <span role="status" className={styles.pendingBadge}>
              <Icon name="bell" size={14} strokeWidth={2.2} />1 pendência
            </span>
          )}
          <button
            type="button"
            className={styles.pillBtn}
            aria-label={`Contexto usado: ${pct}%. Abrir detalhes`}
            title={`Contexto usado: ${pct}%`}
            onClick={() => openModal({ name: 'claudeSettings', id })}
          >
            <ContextRing pct={pct} />
            {pct}%
          </button>
          <button type="button" className={styles.pillBtn} disabled={!busy} onClick={() => void pause(id)}>
            <Icon name="pause" size={14} strokeWidth={3} />
            Pausar
          </button>
          <button type="button" className={styles.square} aria-label="Configurações do agente" title="Configurações do agente" onClick={() => openModal({ name: 'claudeSettings', id })}>
            <Icon name="sliders" size={18} />
          </button>
          <AgentMenu agent={agent} />
        </div>
      </header>

      <div className={styles.scroll} ref={scrollRef} onScroll={onScroll} onWheel={onWheel}>
        <div className={styles.messages}>
          {(start > 0 || loadedOlder) && (
            <div className={styles.older}>
              <span className={styles.olderLine} />
              {start > 0 ? (
                <button type="button" className={styles.olderBtn} aria-busy={loadingOlder} onClick={loadOlder} disabled={loadingOlder}>
                  {loadingOlder ? <span className={styles.olderSpin} aria-hidden="true" /> : <Icon name="chevronsUp" size={16} strokeWidth={2.2} />}
                  {loadingOlder ? 'Carregando mensagens…' : 'Ver mensagens anteriores'}
                  {!loadingOlder && olderHint(agent.items, start) && <span className={styles.olderHint}>{`  ·  ${olderHint(agent.items, start)}`}</span>}
                </button>
              ) : (
                <span className={styles.olderStart}>
                  <Icon name="flag" size={14} />
                  Início da conversa
                </span>
              )}
              <span className={styles.olderLine} />
            </div>
          )}
          {rows.length === 0 && (
            <div className={styles.empty}>
              <span className={styles.emptyIcon} aria-hidden="true">
                <Icon name="chat" size={26} strokeWidth={1.8} />
              </span>
              <div className={styles.emptyTitle}>{agent.totalTokens > 0 ? 'Conversa limpa' : `Converse com ${config.name}`}</div>
              <p>
                {agent.totalTokens > 0
                  ? `${config.name} começa do zero. Configurações, voz e instruções continuam iguais.`
                  : config.projectPath
                    ? `Trabalha na pasta ${folderName(config.projectPath)}.`
                    : 'Trabalha na sua pasta de usuário.'}
              </p>
            </div>
          )}
          {rows.map((r) => {
            switch (r.t) {
              case 'day':
                return <div key={r.key} className={styles.day}>{r.label}</div>;
              case 'new':
                return (
                  <div key={r.key} className={styles.newDiv} role="separator" aria-label="Mensagens novas">
                    <span />
                    NOVAS
                    <span />
                  </div>
                );
              case 'talk':
                return (
                  <div key={r.key} className={styles.talkWrap}>
                    <TalkBlock agentId={id} item={r.item} />
                  </div>
                );
              case 'schedule':
                return (
                  <div key={r.key} className={styles.talkWrap}>
                    <ScheduleBlock agentId={id} item={r.item} />
                  </div>
                );
              case 'notice':
                return (
                  <div key={r.key} className={styles.notice} role="status">
                    <Icon name="compress" size={14} />
                    {r.text}
                  </div>
                );
              case 'error':
                return (
                  <div key={r.key} className={styles.errorRow}>
                    <div className={styles.agentAvatar}>{avatar(36)}</div>
                    <div className={styles.agentBody}>
                      <ErrorCard text={r.text} canRetry={canResend} onRetry={resend} />
                    </div>
                  </div>
                );
              case 'user':
                return (
                  <div key={r.key} className={styles.userWrap}>
                    {r.files.map((f) => (
                      <div key={f} className={styles.attach} title={f}>
                        <span className={styles.attachTile} aria-hidden="true">
                          <Icon name="file" size={18} strokeWidth={1.9} />
                        </span>
                        <div className={styles.attachText}>
                          <div className={styles.attachName}>{fileBaseName(f)}</div>
                          <div className={styles.attachPath}>{f.replace(/[\\/][^\\/]+$/, '')}</div>
                        </div>
                      </div>
                    ))}
                    {r.text && (
                      <div className={styles.userLine}>
                        <ReloadButton className={styles.copy} disabled={!agent.alive} onClick={() => void sendTo([id], r.text, r.files)} />
                        <CopyButton text={r.text} className={styles.copy} />
                        {(() => {
                          const { quote, rest } = splitQuote(r.text);
                          return (
                            <div className={`${styles.user} selectable`}>
                              {quote && <div className={styles.userQuote}>{quote}</div>}
                              {rest}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                    <div className={styles.meta}>
                      {r.at ? `${clock(r.at)} · ` : ''}
                      {r.queued ? 'Na fila · responde quando terminar' : r.read ? 'Lida' : 'Enviada'}
                      <span style={{ color: r.read ? 'var(--read-tick)' : 'var(--muted)', display: 'inline-flex' }}>
                        <Icon name={r.queued ? 'clock' : 'checks'} size={15} strokeWidth={2.4} />
                      </span>
                      {!r.text && <ReloadButton disabled={!agent.alive} onClick={() => void sendTo([id], r.text, r.files)} />}
                    </div>
                  </div>
                );
              case 'btw':
                return (
                  <div key={r.key} className={styles.btwWrap}>
                    <div className={styles.btwAsk}>
                      <span className={styles.btwTag}>
                        <Icon name="branch" size={13} strokeWidth={2.2} />
                        btw · a tarefa continuou
                      </span>
                      <div className={`${styles.btwQ} selectable`}>{r.q}</div>
                    </div>
                    <div className={styles.btwAnswer}>
                      <div className={styles.agentAvatar}>{avatar(28)}</div>
                      <div className={`${styles.btwA} ${r.state === 'error' ? styles.btwErr : ''} selectable`}>
                        {r.state === 'pending' ? (
                          <div className={styles.btwDots} role="status" aria-label="Respondendo">
                            <span />
                            <span />
                            <span />
                          </div>
                        ) : r.state === 'error' ? (
                          r.a || 'Não consegui responder agora.'
                        ) : (
                          <Markdown text={r.a} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              case 'typing':
                return (
                  <div key={r.key} className={styles.typingRow} role="status" aria-label={`${config.name} está trabalhando`}>
                    {avatar(36)}
                    <div className={styles.typing} aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                );
              case 'agent':
                return (
                  <div key={r.key} className={styles.agentRow}>
                    <div className={styles.agentAvatar}>{avatar(36)}</div>
                    <div className={styles.agentBody}>
                      <div className={styles.agentHead}>
                        <span className={styles.agentName}>{config.name}</span>
                        {r.at && <span className={styles.time}>{clock(r.at)}</span>}
                      </div>
                      {r.blocks.map((b, i) => {
                        const first = i === 0 ? styles.first : '';
                        switch (b.t) {
                          case 'text':
                          case 'live': {
                            // O código vai num cartão próprio, fora da bolha; o texto em volta continua em bolhas.
                            const parts = splitCode(b.text);
                            const live = b.t === 'live';
                            return parts.map((p, k) => {
                              const pk = `${b.key}-${k}`;
                              if (p.t === 'code') return <CodeCard key={pk} code={p.code} lang={p.lang} />;
                              const corner = k === 0 ? first : '';
                              if (live)
                                return (
                                  <div key={pk} className={`${styles.bubble} ${corner}`}>
                                    <div className={styles.liveText}>
                                      <Markdown text={p.text} />
                                      {k === parts.length - 1 && <span className={styles.caret} aria-hidden="true" />}
                                    </div>
                                  </div>
                                );
                              return (
                                <div key={pk} className={styles.bubbleLine}>
                                  <div className={`${styles.bubble} ${corner}`}>
                                    <Markdown text={p.text} />
                                  </div>
                                  <CopyButton text={p.text} className={styles.copy} />
                                </div>
                              );
                            });
                          }
                          case 'steps':
                            return <Steps key={b.key} tools={b.tools} project={config.projectPath} />;
                          case 'reading':
                            return <ReadingCard key={b.key} tool={b.tool} running={b.running} />;
                          case 'plan':
                            return <PlanCard key={b.key} input={b.tool.input} active={agent.status === 'thinking' || agent.status === 'runningTool'} />;
                          case 'decision':
                            return <DecisionRow key={b.key} d={b.item} agentId={id} />;
                          case 'files':
                            return <FilesCard key={b.key} files={b.files} project={config.projectPath} />;
                          case 'permission':
                            return <div key={b.key}>{pendingCard()}</div>;
                          case 'proc':
                            return <ProcessCard key={b.key} agent={agent} taskId={b.taskId} />;
                        }
                      })}
                      {r.key === lastAgentKey && !busy && !agent.permission && quickOptions.length > 0 && (
                        <QuickReplies options={quickOptions} disabled={!agent.alive} onPick={(text) => void sendTo([id], text, [])} />
                      )}
                      {r.key === lastAgentKey && !busy && !agent.permission && (
                        <MessageActions
                          text={r.blocks.flatMap((b) => (b.t === 'text' ? [b.text] : [])).join('\n\n')}
                          canRetry={canResend}
                          onRetry={resend}
                        />
                      )}
                    </div>
                  </div>
                );
            }
          })}
          <div />
        </div>
      </div>

      <div className={styles.composer}>
        <VaultBanner agent={agent} />
        <ProcessTray agent={agent} open={trayOpen} onToggle={() => setTrayOpen((o) => !o)} />
        <ChatComposer
          id={`msg-${id}`}
          agentId={id}
          name={config.name}
          disabled={!agent.alive}
          busy={busy}
          canBtw={supportsBtw(agent)}
          onBtw={(q) => void askBtw(id, q)}
          onInterruptSend={(text, files) => interruptAndSend(id, text, files)}
          onPause={() => void pause(id)}
          onSend={(text, files) => sendTo([id], text, files)}
          voice={agent.voice.enabled}
          onToggleVoice={() => {
            const next = !agent.voice.enabled;
            setVoice(id, { enabled: next });
            if (!next) stopSpeech(id);
          }}
          speaking={speaking}
          onStopSpeaking={() => stopSpeech()}
          missingVoiceKey={hasVoiceKey === false}
          onOpenSettings={() => openModal({ name: 'settings' })}
        />
      </div>
    </main>
  );
}
