// Cofre: senhas, chaves e variáveis guardadas só neste computador.
import { invoke } from '@tauri-apps/api/core';

/** Um item como a interface vê. `value` é null nos secretos (só dá para copiar). */
export type VaultItem = { id: number; name: string; value: string | null; note: string; secret: boolean };

export type VaultInput = { id: number | null; name: string; value: string; note: string; secret: boolean };

export const vaultList = () => invoke<VaultItem[]>('vault_list');

/** Cria (id null) ou edita. Ao editar, valor vazio mantém o salvo. */
export const vaultSave = (item: VaultInput) => invoke<number>('vault_save', { item });

export const vaultDelete = (id: number) => invoke<void>('vault_delete', { id });

/** Valor do item, só para copiar. */
export const vaultValue = (id: number) => invoke<string>('vault_value', { id });

/** Nome que vira variável de ambiente dos Claudes (ex.: DATABASE_URL). */
export const isEnvName = (name: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name.trim());
