// Agentes e conversas guardados no disco pelo backend (src-tauri/src/infra/history.rs).
import { invoke } from '@tauri-apps/api/core';
import type { SavedAgent } from '@/utils/snapshot';

export const loadHistory = () => invoke<SavedAgent[]>('history_load');
export const saveHistory = (id: string, data: SavedAgent) => invoke<void>('history_save', { id, data });
export const deleteHistory = (id: string) => invoke<void>('history_delete', { id });
