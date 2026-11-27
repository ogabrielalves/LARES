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

export type DeepseekBalance = { available: boolean; total: string; currency: string };

/** Saldo da conta (consultar não gasta crédito). */
export const deepseekBalance = () => invoke<DeepseekBalance>('deepseek_balance');

export const formatBalance = (b: DeepseekBalance) =>
  `${b.currency === 'USD' ? 'US$' : b.currency === 'CNY' ? '¥' : b.currency} ${Number(b.total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Abre a página de chaves da DeepSeek no navegador. */
export const openDeepseekSite = () => invoke<void>('deepseek_open_site');
