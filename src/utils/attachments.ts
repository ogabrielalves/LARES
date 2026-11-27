/** Junta a mensagem com a lista de arquivos anexados (o Claude abre cada caminho). */
const ATTACH_HEADER = 'Arquivos anexados (abra e leia antes de responder):';
const NO_TEXT = 'Veja os arquivos anexados.';

export function withAttachments(text: string, files: string[]): string {
  const base = text.trim();
  if (files.length === 0) return base;
  const list = files.map((f) => `- ${f}`).join('\n');
  return `${base || NO_TEXT}\n\n${ATTACH_HEADER}\n${list}`;
}

/** O contrário de `withAttachments`: separa o texto que você escreveu dos arquivos anexados. */
export function splitAttachments(message: string): { text: string; files: string[] } {
  const at = message.lastIndexOf(`\n\n${ATTACH_HEADER}\n`);
  if (at < 0) return { text: message, files: [] };
  const files = message
    .slice(at + ATTACH_HEADER.length + 3)
    .split('\n')
    .map((l) => l.replace(/^- /, '').trim())
    .filter(Boolean);
  const text = message.slice(0, at).trim();
  return { text: text === NO_TEXT ? '' : text, files };
}

export const fileBaseName = (path: string) => path.split(/[\\/]+/).filter(Boolean).pop() ?? path;
