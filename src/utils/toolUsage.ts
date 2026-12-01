import type { ChatItem, ToolInput } from '@/types/agent';

/** Estimativa de tokens de um texto (≈ 4 caracteres por token; serve para comparar, não para cobrar). */
export const estTokens = (text: string) => Math.ceil(text.length / 4);

const SHELLS = new Set(['Bash', 'PowerShell']);
/** Programas cujo subcomando diz mais que o programa sozinho (`cargo test`, `git diff`…). */
const WITH_SUB = new Set(['git', 'npm', 'npx', 'pnpm', 'yarn', 'cargo', 'docker', 'gh', 'go', 'dotnet', 'pip', 'uv']);
/** Partes do comando que só preparam o terreno (`cd x && cargo test` conta como `cargo test`). */
const SETUP = /^(cd|export|set|source|Set-Location|\$\w+\s*=|\w+=\S*$)/;

/** "cd x && cargo test --lib" -> "cargo test". */
export function commandKey(command: string): string {
  const parts = command.split(/&&|\|\||;|\n/).map((s) => s.trim()).filter(Boolean);
  const main = parts.find((p) => !SETUP.test(p)) ?? parts[0] ?? '';
  const words = main.replace(/^(\w+=\S+\s+)+/, '').split(/\s+/);
  const bin = (words[0] ?? '').replace(/^["'&]+|["']+$/g, '').replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat)$/i, '');
  if (!bin) return '?';
  const sub = words[1] ?? '';
  return WITH_SUB.has(bin) && /^[a-z][\w-]*$/.test(sub) ? `${bin} ${sub}` : bin;
}

/** Como a ferramenta aparece no ranking: terminal pelo comando, MCP pelo servidor. */
export function toolKey(name: string, input: ToolInput): string {
  if (SHELLS.has(name)) return `Terminal · ${commandKey(typeof input.command === 'string' ? input.command : '')}`;
  if (name.startsWith('mcp__')) return `MCP · ${name.split('__')[1] ?? name}`;
  return name;
}

const readKey = (input: ToolInput) => `${String(input.file_path ?? '')}|${String(input.offset ?? '')}|${String(input.limit ?? '')}`;

/**
 * O agente leu de novo um arquivo que não mudou? Procura, para trás, uma leitura igual (mesmo arquivo,
 * mesmo trecho, mesmo conteúdo) que ainda esteja no contexto: compactar ou zerar a conversa encerra a busca.
 */
export function isRepeatRead(items: ChatItem[], toolUseId: string, result: string): boolean {
  const at = items.findIndex((it) => it.kind === 'tool' && it.toolUseId === toolUseId);
  const cur = items[at];
  if (at < 0 || cur.kind !== 'tool' || cur.name !== 'Read') return false;
  const key = readKey(cur.input);
  for (let i = at - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === 'notice' && it.text.startsWith('Conversa compactada')) return false;
    if (it.kind === 'tool' && it.name === 'Read' && readKey(it.input) === key && it.result === result) return true;
  }
  return false;
}
