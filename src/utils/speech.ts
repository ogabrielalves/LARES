/** Máximo de caracteres lidos em voz alta (a voz é cobrada por texto; o resto fica na tela). */
export const MAX_SPEECH_CHARS = 600;

/** Transforma a resposta em markdown num texto bom de ouvir: sem código, links nem símbolos. */
export function speechText(markdown: string): string {
  let hadCode = false;
  let t = markdown.replace(/```[\s\S]*?```/g, () => {
    hadCode = true;
    return ' ';
  });
  t = t
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_~|]+/g, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > MAX_SPEECH_CHARS) {
    const cut = t.slice(0, MAX_SPEECH_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    t = (end > 200 ? cut.slice(0, end + 1) : cut).trim() + ' O restante está na tela.';
  } else if (hadCode && t) {
    t += ' Deixei o código na tela.';
  }
  return t;
}
