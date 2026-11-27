// DeepSeek: chave, teste e saldo — chamadas ao backend.
// Os agentes DeepSeek rodam no próprio Claude Code, apontado para a API da DeepSeek.
import { invoke } from '@tauri-apps/api/core';
import type { DeepseekModelId, Effort } from '@/types/agent';

export const DEEPSEEK_MODELS: { id: DeepseekModelId; name: string; desc: string }[] = [
  { id: 'deepseek-flash', name: 'V4 Flash', desc: 'Rápido e barato, bom para o dia a dia' },
  { id: 'deepseek-v4-pro', name: 'V4 Pro', desc: 'O mais capaz, para tarefas difíceis (cerca de 4x o preço)' },
];

/** Esforços que fazem diferença na DeepSeek (médio vira alto). */
export const DEEPSEEK_EFFORTS: Effort[] = ['low', 'high', 'max'];
/** Médio não existe na DeepSeek: vira Alto. */
export const deepseekEffort = (e: Effort): Effort => (e === 'medium' ? 'high' : e);

export const isDeepseekModel = (m: string): m is DeepseekModelId => DEEPSEEK_MODELS.some((x) => x.id === m);
export const deepseekModelName = (m: string) => DEEPSEEK_MODELS.find((x) => x.id === m)?.name ?? m;

export const deepseekKeyReady = () => invoke<boolean>('deepseek_key_ready');

/** Guarda a chave (vazia apaga). A chave nunca volta para a interface. */
export const setDeepseekKey = (key: string) => invoke<void>('deepseek_set_key', { key });

/** Testa a chave digitada (ou a salva, se vazia). */
export const testDeepseek = (key: string) => invoke<string>('deepseek_test', { key: key.trim() || null });

export type DeepseekBalance = { available: boolean; total: string; currency: string; /** Queda do saldo registrada nesta leitura. */ spent?: number };

/** Saldo da conta (consultar não gasta crédito). */
/** Data local AAAA-MM-DD (o gasto é contado no dia do computador). */
export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Saldo da conta. Também registra a variação como gasto (no modelo informado, se houver). */
export const deepseekBalance = (model?: string) =>
  invoke<DeepseekBalance>('deepseek_balance', { model: model ?? null, day: localDay() });

export type DeepseekModelSpend = { id: string; name: string; value: number };
export type DeepseekUsage = {
  balance: DeepseekBalance;
  spentMonth: number;
  spentToday: number;
  byModel: DeepseekModelSpend[];
  since: string | null;
};

/** Saldo + gasto do mês, do dia e por modelo (medido pela variação do saldo). */
export const deepseekUsage = () => invoke<DeepseekUsage>('deepseek_usage', { day: localDay() });

export const currencySymbol = (c: string) => (c === 'USD' ? 'US$' : c === 'CNY' ? '¥' : c);
export const formatMoney = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatBalance = (b: DeepseekBalance) =>
  `${b.currency === 'USD' ? 'US$' : b.currency === 'CNY' ? '¥' : b.currency} ${Number(b.total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Abre a página de chaves da DeepSeek no navegador. */
export const openDeepseekSite = (page?: 'usage') => invoke<void>('deepseek_open_site', { page: page ?? null });
