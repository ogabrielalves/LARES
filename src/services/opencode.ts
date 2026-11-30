import { invoke } from '@tauri-apps/api/core';
import type { OpencodeModel } from '@/types/agent';

/** Modelo "padrão do OpenCode": o agente usa o que estiver configurado lá. */
export const OPENCODE_DEFAULT = '';

/** Provedor do OpenCode com chave cadastrável no LARES (a chave nunca volta para a tela). */
export type OpencodeProvider = { id: string; name: string; saved: boolean };

/** A lista de modelos vem do OpenCode e muda quando uma chave de provedor é salva. */
let modelsCache: Promise<OpencodeModel[]> | null = null;

/** Modelos que o OpenCode deste computador oferece (uma consulta enquanto o app fica aberto). */
export const opencodeModels = () => {
  modelsCache ??= invoke<OpencodeModel[]>('opencode_models').catch((e) => {
    modelsCache = null;
    throw e;
  });
  return modelsCache;
};

/** Esquece a lista de modelos (ex.: depois de salvar a chave de um provedor). */
export const resetOpencodeModels = () => {
  modelsCache = null;
};

export const opencodeProviders = () => invoke<OpencodeProvider[]>('opencode_providers');
export const opencodeSetKey = (provider: string, key: string) => invoke<void>('opencode_set_key', { provider, key });
/** Confere a chave salva (ou a digitada) com um pedido só de leitura ao provedor. */
export const opencodeTestKey = (provider: string, key?: string) => invoke<string>('opencode_test_key', { provider, key: key ?? null });
export const opencodeOpenDocs = () => invoke<void>('opencode_open_docs');

/** "deepseek/deepseek-v4-pro" -> "deepseek-v4-pro"; vazio -> "Padrão do OpenCode". */
export const opencodeModelName = (id: string) => (id ? (id.split('/').slice(1).join('/') || id) : 'Padrão do OpenCode');
