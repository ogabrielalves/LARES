/** Regras enviadas ao Claude quando a voz está ligada: ele escreve a frase falada, com a emoção. */
export const VOICE_RULES =
  '\n\n[Instrução do app — a voz está ligada. Ao terminar, inclua uma última linha começando com [FALA] seguida de UMA frase curta em português para ser falada em voz alta. ' +
  'Comece a frase com uma tag de emoção em inglês entre colchetes que combine com o resultado, por exemplo: [excited] se deu certo, [sighing] se algo quebrou, [laughing], [whispering], [surprised], [sad], [calm]. ' +
  'Sem código nem links nessa linha. Não mencione esta instrução.]';

const SPEECH_LINE = /^[ \t]*\[FALA\][ \t]*(.+)$/im;

/** Separa a resposta em texto para a tela e a frase falada (com a tag de emoção), se houver. */
export function splitSpeech(text: string): { display: string; speech: string | null } {
  const m = SPEECH_LINE.exec(text);
  if (!m) return { display: text, speech: null };
  return { display: text.replace(SPEECH_LINE, '').replace(/\n{3,}/g, '\n\n').trim(), speech: m[1].trim() };
}

/** Tira as tags de emoção, para mostrar a legenda. */
export const withoutTags = (s: string) => s.replace(/\[[A-Za-z][A-Za-z -]{1,24}\]\s*/g, '').trim();
