import type { Agent, AgentStatus, ChatItem } from '@/types/agent';
import { plainText, statusLabel, summarizeTool, toolName } from '@/utils/labels';
import { liveDisplay } from '@/utils/voiceStyle';

/** Grupo de cor do status (lista, cabeçalho e bolinhas). */
export type StatusTone = 'think' | 'run' | 'ask' | 'done' | 'idle' | 'err';

export function statusTone(s: AgentStatus): StatusTone {
  switch (s) {
    case 'thinking':
      return 'think';
    case 'runningTool':
      return 'run';
    case 'waitingUser':
      return 'ask';
    case 'done':
      return 'done';
    case 'error':
      return 'err';
    default:
      return 'idle';
  }
}

/** Texto do status no cabeçalho do chat ("Pensando", "Usando terminal"…). */
export const statusText = (a: Agent) => (a.compacting ? 'Compactando' : statusLabel(a.status, a.tool));

/** Hora curta: "09:41". */
export const clock = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** "Hoje", "Ontem" ou "27/11". */
export function dayLabel(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const today = new Date(now);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86_400_000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/** Hora da lista: hoje mostra o horário, antes disso a data. */
export function listTime(ms: number | null): string {
  if (!ms) return '';
  const label = dayLabel(ms);
  return label === 'Hoje' ? clock(ms) : label;
}

/** Momento da última mensagem do agente (para ordenar e mostrar a hora). */
export function lastAt(a: Agent): number | null {
  for (let i = a.items.length - 1; i >= 0; i--) {
    const at = a.items[i].at;
    if (at) return at;
  }
  return null;
}

/** Quantas respostas do agente chegaram depois da última vez que você abriu a conversa. */
export function unreadCount(a: Agent, seen: number | undefined): number {
  const from = seen ?? 0;
  let n = 0;
  for (let i = from; i < a.items.length; i++) if (a.items[i].kind === 'assistant') n++;
  return n;
}

/** Prévia já calculada por agente: o objeto do agente só muda quando ele muda, então dá para reaproveitar. */
const previews = new WeakMap<Agent, string>();

/** Linha de prévia na lista de conversas. */
export function previewOf(a: Agent): string {
  let p = previews.get(a);
  if (p === undefined) previews.set(a, (p = computePreview(a)));
  return p;
}

function computePreview(a: Agent): string {
  const live = liveDisplay(a.streaming);
  if (live) return plainText(live).slice(-160);
  if (a.status === 'waitingUser' && a.permission) {
    if (a.permission.toolName === 'AskUserQuestion') return 'Tem uma pergunta para você.';
    if (a.permission.toolName === 'ExitPlanMode') return 'Montou um plano e espera sua aprovação.';
    return a.permission.description || `Quer usar ${toolName(a.permission.toolName)}.`;
  }
  const last: ChatItem | undefined = a.items[a.items.length - 1];
  if (a.status === 'runningTool' && last?.kind === 'tool') return `${toolName(last.name)}: ${summarizeTool(last.name, last.input)}`;
  if (last?.kind === 'error') return last.text;
  if (a.lastText) return plainText(a.lastText);
  if (last?.kind === 'schedule') return last.phase === 'alert' ? `Hora do agendamento: ${last.info.name}` : `Agendado: ${last.info.name}`;
  if (last?.kind === 'user' && !last.hidden) return `Você: ${last.text}`;
  return 'Envie uma mensagem para começar.';
}
