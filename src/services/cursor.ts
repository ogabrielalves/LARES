import { invoke } from '@tauri-apps/api/core';
import type { Effort } from '@/types/agent';

type CursorModel = { id: string; name: string; desc: string; efforts: Effort[] };
const cache = new Map<string, Promise<CursorModel[]>>();

export const cursorModelId = (id: string) => id.split('[')[0];

export const cursorModelName = (id: string) => cursorModelId(id) || 'Padrão do Cursor';

/** Modelos do `cursor-agent -p` (usado pela Leitura; o esforço faz parte do nome). */
export const cursorReaderModels = () => invoke<{ id: string; name: string; desc: string }[]>('cursor_reader_models');

export function cursorModels(projectPath = '') {
  const known = cache.get(projectPath);
  if (known) return known;

  const request = invoke<CursorModel[]>('cursor_models', { projectPath: projectPath || null });
  request.catch(() => cache.delete(projectPath));
  cache.set(projectPath, request);
  return request;
}

export type CursorUsage = {
  plan: string | null;
  resetsAt: number | null;
  limits: { label: string; usedPercent: number }[];
  extraUsed: number | null;
  extraLimit: number | null;
  teamUsed: number | null;
};

export const cursorUsage = () => invoke<CursorUsage>('cursor_usage');
