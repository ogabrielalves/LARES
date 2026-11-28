// As regras de voz enviadas ao modelo ficam em `src-tauri/src/prompts`; aqui só se lê a resposta.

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
