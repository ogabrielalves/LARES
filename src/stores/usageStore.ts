import { create } from 'zustand';
import type { AgentColor, Engine } from '@/types/agent';
import { localDay } from '@/services/deepseek';

/** O que um agente gastou num dia. Custo em USD (Claude: estimativa de preço da API; DeepSeek: queda do saldo). */
export type DayUsage = {
  cost: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
  userMsgs: number;
  doneMsgs: number;
};

export type AgentMeta = { name: string; engine: Engine; color: AgentColor; accessory: string };

type Ledger = {
  /** Agentes que já gastaram algo (ficam mesmo depois de apagados, para o histórico). */
  agents: Record<string, AgentMeta>;
  /** dia (AAAA-MM-DD) -> agente -> uso. */
  days: Record<string, Record<string, DayUsage>>;
};

type UsageState = Ledger & {
  add: (agentId: string, meta: AgentMeta, patch: Partial<DayUsage>) => void;
};

const KEY = 'claudios-usage-v1';
/** Guarda ~13 meses. */
const MAX_DAYS = 400;

const empty = (): DayUsage => ({ cost: 0, input: 0, output: 0, cacheRead: 0, cacheCreation: 0, userMsgs: 0, doneMsgs: 0 });

function load(): Ledger {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Ledger;
      if (v && typeof v === 'object' && v.agents && v.days) return v;
    }
  } catch {
    /* registro corrompido: começa do zero */
  }
  return { agents: {}, days: {} };
}

function save(l: Ledger) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ agents: l.agents, days: l.days }));
  } catch {
    /* sem espaço: segue só em memória */
  }
}

export const useUsageStore = create<UsageState>((set) => ({
  ...load(),
  add: (agentId, meta, patch) =>
    set((s) => {
      const day = localDay();
      const today = { ...(s.days[day] ?? {}) };
      const cur = today[agentId] ?? empty();
      const next = { ...cur };
      for (const k of Object.keys(patch) as (keyof DayUsage)[]) next[k] = cur[k] + Math.max(0, patch[k] ?? 0);
      today[agentId] = next;
      let days = { ...s.days, [day]: today };
      const keys = Object.keys(days).sort();
      if (keys.length > MAX_DAYS) days = Object.fromEntries(keys.slice(-MAX_DAYS).map((k) => [k, days[k]]));
      const ledger = { agents: { ...s.agents, [agentId]: meta }, days };
      save(ledger);
      return ledger;
    }),
}));

export const metaOf = (a: { config: { name: string; engine: Engine; color: AgentColor; accessory: string } }): AgentMeta => ({
  name: a.config.name,
  engine: a.config.engine ?? 'claude',
  color: a.config.color,
  accessory: a.config.accessory,
});
