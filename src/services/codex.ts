import { invoke } from '@tauri-apps/api/core';

export type CodexLimit = {
  name: string | null;
  minutes: number | null;
  usedPercent: number;
  resetsAt: number | null;
};

export const codexUsage = () => invoke<CodexLimit[]>('codex_usage');

type CodexModel = { id: string; name: string; desc: string };
const pending = new Map<string, Promise<CodexModel[]>>();

export function codexModels(projectPath = '') {
  const active = pending.get(projectPath);
  if (active) return active;

  const request = invoke<CodexModel[]>('codex_models', { projectPath: projectPath || null })
    .finally(() => pending.delete(projectPath));
  pending.set(projectPath, request);
  return request;
}
