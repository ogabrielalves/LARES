// Os 14 estados que o app mostra de cada agente (design "Status dos agentes"): cada um tem cor, forma,
// movimento e texto próprios. Tudo é derivado do que o agente já tem; nada novo vem do backend.
import type { Agent } from '@/types/agent';
import { liveDisplay } from '@/utils/voiceStyle';

export type StatusKind =
  | 'online'
  | 'digitando'
  | 'pensando'
  | 'terminal'
  | 'arquivos'
  | 'web'
  | 'espera'
  | 'segundo'
  | 'comunicando'
  | 'erro'
  | 'concluido'
  | 'pausado'
  | 'inativo'
  | 'offline';

/** Grupo do estado: atividade (trabalhando), atenção (pede você) ou repouso. */
export type StatusGroup = 'atividade' | 'atencao' | 'repouso';

const GROUP: Record<StatusKind, StatusGroup> = {
  digitando: 'atividade',
  pensando: 'atividade',
  terminal: 'atividade',
  arquivos: 'atividade',
  web: 'atividade',
  segundo: 'atividade',
  comunicando: 'atividade',
  espera: 'atencao',
  erro: 'atencao',
  online: 'repouso',
  concluido: 'repouso',
  pausado: 'repouso',
  inativo: 'repouso',
  offline: 'repouso',
};
export const statusGroup = (k: StatusKind) => GROUP[k];
export const isActivity = (k: StatusKind) => GROUP[k] === 'atividade';

const MIN = 60_000;
const HOUR = 60 * MIN;
/** "Concluído agora" vira Online sozinho depois de 1 minuto. */
const DONE_FOR = MIN;
/** Online até 2 min sem atividade; depois Inativo; passadas 24 h, Offline. */
const ONLINE_FOR = 2 * MIN;
const OFFLINE_AFTER = 24 * HOUR;

const SHELL = new Set(['Bash', 'PowerShell']);
const FILES = new Set(['Read', 'Write', 'Edit', 'NotebookEdit', 'Glob', 'Grep']);
const WEB = new Set(['WebFetch', 'WebSearch']);

/** Última atividade (a mais recente entre a mudança de status e o último item do chat). */
function lastActivity(a: Agent): number {
  let at = a.statusAt || 0;
  for (let i = a.items.length - 1; i >= 0; i--) {
    const t = a.items[i].at;
    if (t) {
      at = Math.max(at, t);
      break;
    }
  }
  return at;
}

/** Uma conversa com outro agente conta como "comunicando" por este tempo depois da última mensagem. */
const TALK_FOR = 20_000;

/** A conversa com outro agente que está acontecendo agora (mensagem nos últimos segundos e não pausada). */
export function activeTalk(a: Agent, now: number) {
  for (let i = a.items.length - 1; i >= 0; i--) {
    const it = a.items[i];
    if (it.kind !== 'talk' || it.paused) continue;
    const last = it.msgs[it.msgs.length - 1];
    if (last && now - last.at < TALK_FOR) return it;
  }
  return null;
}

/** Quantos /btw estão sendo respondidos agora. */
export const pendingBtw = (a: Agent) => a.items.filter((i) => i.kind === 'btw' && i.state === 'pending').length;

/** O estado a mostrar agora. Só um por vez, o de maior prioridade (erro, espera, concluído, atividade…). */
export function statusKind(a: Agent, now: number): StatusKind {
  if (!a.alive) return a.status === 'error' ? 'erro' : 'offline';
  if (a.status === 'error') return 'erro';
  if (a.status === 'waitingUser') return 'espera';
  if (activeTalk(a, now)) return 'comunicando';
  if (a.status === 'thinking' || a.status === 'runningTool' || a.compacting) {
    if (pendingBtw(a) > 0) return 'segundo';
    if (a.status === 'runningTool' && a.tool) {
      if (SHELL.has(a.tool)) return 'terminal';
      if (FILES.has(a.tool)) return 'arquivos';
      if (WEB.has(a.tool)) return 'web';
    }
    return a.status === 'thinking' && liveDisplay(a.streaming) ? 'digitando' : 'pensando';
  }
  if (a.status === 'done' && now - a.statusAt < DONE_FOR) return 'concluido';
  if (a.status === 'paused') return 'pausado';
  const idle = now - lastActivity(a);
  if (idle >= OFFLINE_AFTER) return 'offline';
  if (idle >= ONLINE_FOR) return 'inativo';
  return 'online';
}

/** "00:42" ou "1:05:09". */
export function clockTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`;
}

/** "12 min", "3 h" (troca de unidade sozinho). */
export function idleSpan(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MIN))} min`;
  return `${Math.floor(ms / HOUR)} h`;
}

/** Texto curto do estado (no máximo ~24 caracteres, no gerúndio). */
export function statusPhrase(a: Agent, kind: StatusKind, now: number): string {
  switch (kind) {
    case 'online':
      return 'Online';
    case 'digitando':
      return 'Digitando…';
    case 'pensando':
      return a.compacting ? 'Compactando…' : 'Pensando…';
    case 'terminal':
      return `Terminal · ${clockTime(now - a.statusAt)}`;
    case 'arquivos': {
      const n = filesTouched(a);
      return n > 1 ? `Editando ${n} arquivos` : n === 1 ? 'Editando 1 arquivo' : 'Editando arquivos';
    }
    case 'web':
      return 'Pesquisando…';
    case 'segundo':
      return 'Rodando · /btw';
    case 'comunicando':
      return `Conversando com ${activeTalk(a, now)?.peer.name ?? 'outro agente'}`;
    case 'espera':
      return 'Esperando você';
    case 'erro':
      return 'Algo deu errado';
    case 'concluido':
      return 'Concluído agora';
    case 'pausado':
      return 'Pausado';
    case 'inativo':
      return `Inativo há ${idleSpan(now - lastActivity(a))}`;
    case 'offline':
      return 'Offline';
  }
}

/** Quantos arquivos diferentes o agente mexeu na tarefa atual (desde sua última mensagem). */
function filesTouched(a: Agent): number {
  const seen = new Set<string>();
  for (let i = a.items.length - 1; i >= 0; i--) {
    const it = a.items[i];
    if (it.kind === 'user') break;
    if (it.kind === 'tool' && FILES.has(it.name)) {
      const p = it.input.file_path ?? it.input.notebook_path ?? it.input.path ?? it.input.pattern;
      if (typeof p === 'string') seen.add(p);
    }
  }
  return seen.size;
}

/** Nome por extenso do estado (para leitores de tela e dicas). */
export const STATUS_NAME: Record<StatusKind, string> = {
  online: 'Online',
  digitando: 'Digitando',
  pensando: 'Pensando',
  terminal: 'Executando no terminal',
  arquivos: 'Editando arquivos',
  web: 'Pesquisando na web',
  espera: 'Esperando sua resposta',
  segundo: 'Em segundo plano',
  comunicando: 'Conversando com outro agente',
  erro: 'Erro',
  concluido: 'Concluído',
  pausado: 'Pausado',
  inativo: 'Inativo',
  offline: 'Offline',
};

/** O /btw roda numa cópia da conversa do Claude Code: só existe para agentes Claude e DeepSeek. */
export const supportsBtw = (a: Agent) => a.alive && (a.config.engine ?? 'claude') !== 'opencode' && (a.config.engine ?? 'claude') !== 'chatgpt';
