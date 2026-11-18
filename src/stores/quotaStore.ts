import { create } from 'zustand';
import type { QuotaWindow } from '@/types/agent';

type QuotaState = {
  fiveHour: QuotaWindow | null;
  sevenDay: QuotaWindow | null;
  set: (fiveHour: QuotaWindow | null, sevenDay: QuotaWindow | null) => void;
};

/** Cota da conta (a mesma para todos os Claudes). Mantém o último valor conhecido. */
export const useQuotaStore = create<QuotaState>((set) => ({
  fiveHour: null,
  sevenDay: null,
  set: (fiveHour, sevenDay) => set((s) => ({ fiveHour: fiveHour ?? s.fiveHour, sevenDay: sevenDay ?? s.sevenDay })),
}));
