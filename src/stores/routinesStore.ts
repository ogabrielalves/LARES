import { create } from 'zustand';

export type RoutineDay = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';
/** `auto`: rodou no horário; `test`: "Testar agora"; `late`: rodou ao abrir o app; `skip`: horário perdido e pulado. */
export type RunKind = 'auto' | 'test' | 'late' | 'skip';
export type Run = { at: number; kind: RunKind };

export type Routine = {
  id: string;
  agentId: string;
  name: string;
  on: boolean;
  days: RoutineDay[];
  /** "HH:MM", no horário deste computador. */
  time: string;
  instr: string;
  /** Pede ao agente para responder só "Sem novidades." quando não houver nada a dizer. */
  silent: boolean;
  /** Horário perdido (app fechado): `late` roda ao abrir, `skip` ignora. */
  closed: 'late' | 'skip';
  runs: Run[];
  /** Dia (aaaa-m-d) da última execução ou salto: evita rodar duas vezes no mesmo dia. */
  lastDay: string;
  /** Quando o horário foi definido (ms): horários de hoje anteriores a isto não valem. */
  armedAt: number;
};

const KEY = 'lares-routines';
const MAX_RUNS = 20;

const load = (): Routine[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r.id === 'string' && typeof r.agentId === 'string') : [];
  } catch {
    return [];
  }
};

type State = {
  routines: Routine[];
  add: (agentId: string) => string;
  create: (r: Pick<Routine, 'agentId' | 'name' | 'days' | 'time' | 'instr' | 'silent' | 'closed'>) => string;
  patch: (id: string, p: Partial<Omit<Routine, 'id' | 'agentId'>>) => void;
  remove: (id: string) => void;
  addRun: (id: string, kind: RunKind) => void;
  dropAgent: (agentId: string) => void;
};

export const useRoutinesStore = create<State>((set, get) => {
  const commit = (routines: Routine[]) => {
    set({ routines });
    try {
      localStorage.setItem(KEY, JSON.stringify(routines));
    } catch {
      /* sem storage: vale só até fechar o app */
    }
  };
  return {
    routines: load(),
    add: (agentId) => {
      const id = crypto.randomUUID();
      const r: Routine = { id, agentId, name: '', on: true, days: ['seg', 'ter', 'qua', 'qui', 'sex'], time: '09:00', instr: '', silent: true, closed: 'late', runs: [], lastDay: '', armedAt: Date.now() };
      commit([...get().routines, r]);
      return id;
    },
    create: (p) => {
      const id = crypto.randomUUID();
      commit([...get().routines, { ...p, id, on: true, runs: [], lastDay: '', armedAt: Date.now() }]);
      return id;
    },
    patch: (id, p) =>
      commit(
        get().routines.map((r) => {
          if (r.id !== id) return r;
          const reschedule = ('days' in p && p.days !== r.days) || ('time' in p && p.time !== r.time) || ('on' in p && p.on && !r.on);
          return { ...r, ...p, ...(reschedule ? { armedAt: Date.now() } : {}) };
        }),
      ),
    remove: (id) => commit(get().routines.filter((r) => r.id !== id)),
    addRun: (id, kind) => commit(get().routines.map((r) => (r.id === id ? { ...r, runs: [{ at: Date.now(), kind }, ...r.runs].slice(0, MAX_RUNS) } : r))),
    dropAgent: (agentId) => commit(get().routines.filter((r) => r.agentId !== agentId)),
  };
});
