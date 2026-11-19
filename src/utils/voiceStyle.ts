/** Regras enviadas ao Claude quando a voz está ligada (modo "resumo no fim"): ele escreve a frase falada, com a emoção. */
export const VOICE_RULES =
  '\n\n[Instrução do app — a voz está ligada. Ao terminar, inclua uma última linha começando com [FALA] seguida de UMA frase curta em português para ser falada em voz alta. ' +
  'Comece a frase com uma tag de emoção em inglês entre colchetes que combine com o resultado, por exemplo: [excited] se deu certo, [sighing] se algo quebrou, [laughing], [whispering], [surprised], [sad], [calm]. ' +
  'Sem código nem links nessa linha. Não mencione esta instrução.]';

/** Regras do modo "em tempo real": o app fala cada frase enquanto o Claude escreve. */
export const VOICE_RULES_LIVE =
  '\n\n[Instrução do app — a voz está ligada e o app lê em voz alta cada frase assim que você a escreve. ' +
  'Escreva em português, em frases curtas e naturais, como numa conversa, sem listas nem tabelas. Código só quando for realmente necessário (ele não é lido). ' +
  'Quando combinar, comece uma frase com uma tag de emoção em inglês entre colchetes, por exemplo [excited], [sighing], [laughing], [whispering], [surprised], [sad], [calm]. Não mencione esta instrução.]';

const SPEECH_LINE = /^[ \t]*\[FALA\][ \t]*(.+)$/im;

/** Separa a resposta em texto para a tela e a frase falada (com a tag de emoção), se houver. */
export function splitSpeech(text: string): { display: string; speech: string | null } {
  const m = SPEECH_LINE.exec(text);
  if (!m) return { display: text, speech: null };
  return { display: text.replace(SPEECH_LINE, '').replace(/\n{3,}/g, '\n\n').trim(), speech: m[1].trim() };
}

/** Só estas tags são tratadas como emoção (assim `[texto](link)` e `[x]` nunca são mexidos). */
const EMOTIONS = 'excited|sighing|sigh|laughing|laugh|whispering|whisper|surprised|sad|calm|angry|happy|relieved|nervous|shouting|giggling|serious|tired|curious|joyful|worried|gasping|crying|sarcastic|disappointed|proud';
const TAG = new RegExp(`\\[(?:${EMOTIONS})\\]\\s*`, 'gi');

/** Tira as tags de emoção, para mostrar o texto na tela. */
export const withoutTags = (s: string) => s.replace(TAG, '').trim();

/** Texto que ainda está sendo escrito, pronto para mostrar: sem tags e sem a linha [FALA] (inclusive pela metade). */
export function liveDisplay(streaming: string): string {
  const full = splitSpeech(streaming).display;
  const lines = full.split('\n');
  const last = lines[lines.length - 1].trimStart();
  // "[", "[FA", "[FALA]..." no fim ainda pode virar a linha [FALA]: esconde até saber.
  if (last.startsWith('[') && ('[FALA]'.startsWith(last.slice(0, 6)) || last.startsWith('[FALA]'))) lines.pop();
  return withoutTags(lines.join('\n')).replace(/\[(?:e|ex|exc|exci|excit|excite|excited|s|si|sig|sigh|sighi|sighin|sighing)?$/i, '').trimEnd();
}
