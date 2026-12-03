import type { Routine, RoutineDay } from '@/stores/routinesStore';

export const WEEK: { id: RoutineDay; letter: string; full: string; short: string }[] = [
  { id: 'seg', letter: 'S', full: 'Segunda', short: 'seg' },
  { id: 'ter', letter: 'T', full: 'Terça', short: 'ter' },
  { id: 'qua', letter: 'Q', full: 'Quarta', short: 'qua' },
  { id: 'qui', letter: 'Q', full: 'Quinta', short: 'qui' },
  { id: 'sex', letter: 'S', full: 'Sexta', short: 'sex' },
  { id: 'sab', letter: 'S', full: 'Sábado', short: 'sáb' },
  { id: 'dom', letter: 'D', full: 'Domingo', short: 'dom' },
];
export const ALL_DAYS: RoutineDay[] = WEEK.map((d) => d.id);
export const WEEKDAYS: RoutineDay[] = ['seg', 'ter', 'qua', 'qui', 'sex'];
export const WEEKEND: RoutineDay[] = ['sab', 'dom'];

/** `Date.getDay()` (0 = domingo) para o nosso dia. */
const DAY_OF = (d: Date): RoutineDay => ALL_DAYS[(d.getDay() + 6) % 7];

export const sameDays = (a: RoutineDay[], b: RoutineDay[]) => a.length === b.length && a.every((x) => b.includes(x));

export function daysText(days: RoutineDay[]): string {
  if (days.length === 7) return 'Todo dia';
  if (sameDays(days, WEEKDAYS)) return 'Dias úteis';
  if (sameDays(days, WEEKEND)) return 'Fins de semana';
  if (days.length === 0) return 'Nenhum dia';
  return WEEK.filter((d) => days.includes(d.id)).map((d) => d.short).join(', ');
}

export const scheduleText = (r: Routine) => `${daysText(r.days)} às ${r.time}`;

const at = (base: Date, time: string): Date => {
  const [h, m] = time.split(':').map((n) => parseInt(n, 10) || 0);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
};

export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Próxima execução marcada (null se a rotina não tem dias). */
export function nextRun(r: Routine, now = new Date()): Date | null {
  if (r.days.length === 0) return null;
  for (let i = 0; i < 8; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() + i);
    if (!r.days.includes(DAY_OF(day))) continue;
    const when = at(day, r.time);
    if (when.getTime() > now.getTime()) return when;
  }
  return null;
}

export function nextRunText(r: Routine, now = new Date()): string {
  if (!r.on) return 'Pausada. Não roda até você ativar.';
  const n = nextRun(r, now);
  if (!n) return 'Escolha pelo menos um dia.';
  const days = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  const when = days === 0 ? 'hoje' : days === 1 ? 'amanhã' : WEEK.find((d) => d.id === DAY_OF(n))!.full.toLowerCase();
  return `Ativa. Próxima: ${when}, ${r.time}`;
}

/** "Hoje, 09:00" / "Ontem, 09:00" / "Segunda, 09:00" / "12/11, 09:00". */
export function whenText(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const diff = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  const day = diff === 0 ? 'Hoje' : diff === 1 ? 'Ontem' : diff < 7 ? WEEK.find((w) => w.id === DAY_OF(d))!.full : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `${day}, ${hm}`;
}

/** Só dispara dentro desta janela depois da hora marcada; depois dela é "perdida" (app fechado). */
export const GRACE_MS = 2 * 60_000;

export type Due = 'wait' | 'fire' | 'missed';

/** A rotina está na hora? `missed`: a hora passou com o app fechado (vale a regra "rodar ao abrir" ou "pular"). */
export function dueState(r: Routine, now = new Date()): Due {
  if (!r.on || r.days.length === 0 || !r.instr.trim()) return 'wait';
  if (!r.days.includes(DAY_OF(now))) return 'wait';
  if (r.lastDay === dayKey(now)) return 'wait';
  const sched = at(now, r.time).getTime();
  if (now.getTime() < sched) return 'wait';
  if (sched < r.armedAt) return 'wait'; // criada ou editada depois da hora de hoje: vale a partir de amanhã
  return now.getTime() - sched > GRACE_MS ? 'missed' : 'fire';
}

/** O texto que vai ao agente. */
export function routineMessage(r: Routine): string {
  const name = r.name.trim() || 'sem nome';
  const quiet = r.silent ? '\n\nSe não houver nada de novo a relatar, responda só: "Sem novidades."' : '';
  return `[Rotina: ${name}]\n${r.instr.trim()}${quiet}`;
}
