import { create } from 'zustand';

/** Agendamento criado pelo agente a pedido do usuário no chat ("me avisa em 30 minutos"). */
export type ScheduleRun = { at: number; res: string; ok: boolean };
export type Schedule = {
  id: string;
  agentId: string;
  name: string;
  short: string;
  /** O que o agente vai fazer quando chegar a hora. */
  act: string;
  /** O pedido do usuário, com as palavras dele. */
  quote: string;
  kind: 'once' | 'every';
  min: number;
  made: number;
  /** Próxima execução (ms). Em pausa, vale `left`. */
  due: number;
  paused: boolean;
  /** Tempo que faltava (ms) quando foi pausado. */
  left: number;
  /** `once` que já rodou. */
  done: boolean;
  runs: ScheduleRun[];
};

const KEY = 'lares-schedules';
const MAX_RUNS = 20;

const load = (): Schedule[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((s) => s && typeof s.id === 'string' && typeof s.agentId === 'string') : [];
  } catch {
    return [];
  }
};

type State = {
  items: Schedule[];
  create: (s: { agentId: string; name: string; short: string; act: string; quote: string; kind: 'once' | 'every'; min: number }) => Schedule;
  patch: (id: string, p: Partial<Omit<Schedule, 'id' | 'agentId'>>) => void;
  addRun: (id: string, res: string, ok?: boolean) => void;
  remove: (id: string) => void;
  restore: (s: Schedule) => void;
  dropAgent: (agentId: string) => void;
};

export const useScheduleStore = create<State>((set, get) => {
  const commit = (items: Schedule[]) => {
    set({ items });
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* sem storage: vale só até fechar o app */
    }
  };
  return {
    items: load(),
    create: (p) => {
      const now = Date.now();
      const s: Schedule = { ...p, id: crypto.randomUUID(), made: now, due: now + p.min * 60_000, paused: false, left: 0, done: false, runs: [] };
      commit([...get().items, s]);
      return s;
    },
    patch: (id, p) => commit(get().items.map((s) => (s.id === id ? { ...s, ...p } : s))),
    addRun: (id, res, ok = true) =>
      commit(get().items.map((s) => (s.id === id ? { ...s, runs: [...s.runs, { at: Date.now(), res, ok }].slice(-MAX_RUNS) } : s))),
    remove: (id) => commit(get().items.filter((s) => s.id !== id)),
    restore: (s) => commit([...get().items.filter((x) => x.id !== s.id), s]),
    dropAgent: (agentId) => commit(get().items.filter((s) => s.agentId !== agentId)),
  };
});

/** Próxima execução de um agendamento (repetidos pulam as que já passaram). */
export function nextDue(s: Schedule, now: number): number {
  if (s.paused) return now + s.left;
  if (s.kind === 'every' && s.due <= now) {
    const step = s.min * 60_000;
    return s.due + Math.ceil((now - s.due + 1) / step) * step;
  }
  return s.due;
}
export const isDone = (s: Schedule) => !s.paused && s.kind === 'once' && s.done;

/** Mensagem que o agente recebe quando chega a hora. */
export const scheduleMessage = (s: Schedule) =>
  `[Agendamento: ${s.name}]\nChegou a hora de um agendamento que você criou a pedido do usuário${s.quote ? ` (“${s.quote}”)` : ''}. Faça agora:\n${s.act}`;
