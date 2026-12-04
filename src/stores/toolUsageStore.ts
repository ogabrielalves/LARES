import { create } from 'zustand';
import { localDay } from '@/services/deepseek';

/** Quanto uma ferramenta pôs no contexto num dia (tokens estimados pelo tamanho do resultado). */
export type ToolTally = { calls: number; tokens: number };

/** Um dia: o resultado de cada ferramenta e as leituras repetidas de arquivo que não mudou. */
export type ToolDay = { tools: Record<string, ToolTally>; repeatReads: number; repeatTokens: number };

type State = {
  /** dia (AAAA-MM-DD) -> uso. */
  days: Record<string, ToolDay>;
  add: (key: string, tokens: number, repeat: boolean) => void;
  replace: (days: Record<string, ToolDay>) => void;
};

const KEY = 'lares-tool-usage-v1';
const MAX_DAYS = 400;

function load(): Record<string, ToolDay> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, ToolDay>;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** Quanto cada ferramenta pôs no contexto dos agentes (a parte "o que ocupou o contexto" da tela de Uso). */
function persist(days: Record<string, ToolDay>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(days));
  } catch {
    return;
  }
}

export const useToolUsageStore = create<State>((set) => ({
  days: load(),
  replace: (days) => {
    persist(days);
    set({ days });
  },
  add: (key, tokens, repeat) =>
    set((s) => {
      const day = localDay();
      const cur = s.days[day] ?? { tools: {}, repeatReads: 0, repeatTokens: 0 };
      const t = cur.tools[key] ?? { calls: 0, tokens: 0 };
      const next: ToolDay = {
        tools: { ...cur.tools, [key]: { calls: t.calls + 1, tokens: t.tokens + tokens } },
        repeatReads: cur.repeatReads + (repeat ? 1 : 0),
        repeatTokens: cur.repeatTokens + (repeat ? tokens : 0),
      };
      let days = { ...s.days, [day]: next };
      const keys = Object.keys(days).sort();
      if (keys.length > MAX_DAYS) days = Object.fromEntries(keys.slice(-MAX_DAYS).map((k) => [k, days[k]]));
      try {
        localStorage.setItem(KEY, JSON.stringify(days));
      } catch {
        /* sem espaço: segue só em memória */
      }
      return { days };
    }),
}));
