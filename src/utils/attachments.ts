/** Junta a mensagem com a lista de arquivos anexados (o Claude abre cada caminho). */
export function withAttachments(text: string, files: string[]): string {
  const base = text.trim();
  if (files.length === 0) return base;
  const list = files.map((f) => `- ${f}`).join('\n');
  return `${base || 'Veja os arquivos anexados.'}\n\nArquivos anexados (abra e leia antes de responder):\n${list}`;
}

export const fileBaseName = (path: string) => path.split(/[\\/]+/).filter(Boolean).pop() ?? path;
