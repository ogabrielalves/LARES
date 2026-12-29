import type { ReaderConfig } from '@/types/agent';

/** Ferramenta com que o agente pede a leitura (ver `infra/reader.rs`). */
export const READ_TOOL = 'mcp__lares__ler_arquivos';

const CLAUDE_NAMES: Record<string, string> = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus', 'deepseek-flash': 'DeepSeek V4 Flash', 'deepseek-v4-pro': 'DeepSeek V4 Pro' };

/** "haiku" → "Haiku"; "opencode/big-pickle" → "big-pickle". */
export const readerModelName = (model: string) => CLAUDE_NAMES[model] ?? (model.split('/').slice(1).join('/') || model);

export const DEFAULT_READER: ReaderConfig = { engine: 'claude', model: 'haiku', effort: 'low' };

export type Reading = { model: string; seconds: number; before: number; after: number; summary: string };

/** A primeira linha da resposta da ferramenta: `[Leitura · modelo · 9 s · 8400 → 620 tokens]`. */
export function parseReading(result: string): Reading | null {
  const m = /^\[Leitura · (.+?) · (\d+) s · (\d+) → (\d+) tokens\]\n?/.exec(result);
  return m ? { model: m[1], seconds: Number(m[2]), before: Number(m[3]), after: Number(m[4]), summary: result.slice(m[0].length) } : null;
}
