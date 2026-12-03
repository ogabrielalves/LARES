/** Citação no começo da mensagem: linhas com "> ", uma linha em branco e a resposta. */
const LIMIT = 1500;

export function withQuote(quote: string | undefined, text: string): string {
  const q = quote?.trim();
  if (!q) return text;
  const block = q.slice(0, LIMIT).split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join('\n');
  return `${block}\n\n${text}`;
}

/** Separa a citação do começo da mensagem (se houver) do resto. */
export function splitQuote(text: string): { quote: string | null; rest: string } {
  if (!text.startsWith('> ') && !text.startsWith('>\n')) return { quote: null, rest: text };
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length && /^>(\s|$)/.test(lines[i])) i++;
  const quote = lines.slice(0, i).map((l) => l.replace(/^>\s?/, '')).join('\n').trim();
  if (!quote) return { quote: null, rest: text };
  return { quote, rest: lines.slice(i).join('\n').replace(/^\n+/, '') };
}
