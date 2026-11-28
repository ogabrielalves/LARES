// Memória de cada agente: o que ele guarda entre conversas (fica só neste computador).
import { invoke } from '@tauri-apps/api/core';

export type Memory = { id: number; text: string; by: 'agent' | 'user'; at: number };
export type MemoryView = { enabled: boolean; items: Memory[] };

/** Tamanho máximo de uma memória (o mesmo limite do app). */
export const MEMORY_MAX_CHARS = 400;

export const memoryList = (id: string) => invoke<MemoryView>('memory_list', { id });
export const memoryAdd = (id: string, text: string) => invoke<number>('memory_add', { id, text });
export const memoryEdit = (id: string, mem: number, text: string) => invoke<void>('memory_edit', { id, mem, text });
export const memoryDelete = (id: string, mem: number) => invoke<void>('memory_delete', { id, mem });
export const memoryClear = (id: string) => invoke<void>('memory_clear', { id });
export const memorySetEnabled = (id: string, enabled: boolean) => invoke<void>('memory_set_enabled', { id, enabled });
