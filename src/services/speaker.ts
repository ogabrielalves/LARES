// Fila de falas: os Claudes falam um de cada vez, na ordem em que terminam.
import { errorMessage } from '@/services/agents';
import { speak } from '@/services/voice';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import { resetLive } from '@/services/liveSpeech';
import { MAX_SPEECH_CHARS, speechText } from '@/utils/speech';
import { splitSpeech, withoutTags } from '@/utils/voiceStyle';

/** Ao ligar "Responder por voz", a janela "Conversa por voz" abre sozinha quando o Claude vai falar (se não houver outra janela aberta). */
function openVoiceWindow(agentId: string) {
  const ui = useUiStore.getState();
  const open = ui.modal;
  if (open === null || open.name === 'voice') ui.openModal({ name: 'voice', id: agentId });
}

/** O plano gratuito do Fish Audio aceita poucos pedidos ao mesmo tempo; as frases esperam a vez. */
const MAX_PARALLEL = 3;
let inFlight = 0;
const waiting: (() => void)[] = [];

async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (inFlight >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  inFlight++;
  try {
    return await job();
  } finally {
    inFlight--;
    waiting.shift()?.();
  }
}

/** `bytes` já começa a ser gerado quando a frase entra na fila, então a próxima está pronta quando a atual acaba. */
type Item = { agentId: string; text: string; voiceId: string; bytes: Promise<ArrayBuffer | string>; turn: number; replay?: boolean };

/** Áudio da última resposta de cada Claude (todas as frases do turno), para ouvir de novo sem chamar a API. */
type Saved = { turn: number; parts: { text: string; bytes: ArrayBuffer }[] };
const lastTurn = new Map<string, Saved>();
/** Número do turno atual de cada Claude; cada frase enfileirada leva o número do turno em que nasceu. */
const turnNo = new Map<string, number>();

function remember(item: Item, bytes: ArrayBuffer) {
  let saved = lastTurn.get(item.agentId);
  if (!saved || saved.turn !== item.turn) {
    saved = { turn: item.turn, parts: [] };
    lastTurn.set(item.agentId, saved);
  }
  saved.parts.push({ text: item.text, bytes });
  useSpeechStore.getState().setReplayable(item.agentId, true);
}

/** Avisa que o turno terminou (chamar depois de enfileirar a última frase): a próxima resposta é outro turno. */
export function endSpeechTurn(agentId: string) {
  turnNo.set(agentId, (turnNo.get(agentId) ?? 0) + 1);
}

/** Esquece o áudio guardado de um Claude (ao apagá-lo). */
export function forgetSpeech(agentId: string) {
  lastTurn.delete(agentId);
  turnNo.delete(agentId);
  useSpeechStore.getState().setReplayable(agentId, false);
}

/** Fala de novo a última resposta com o áudio já guardado: nenhuma chamada à API. */
export function replaySpeech(agentId: string, voiceId: string) {
  const saved = lastTurn.get(agentId);
  if (!saved?.parts.length) return;
  stopSpeech(agentId);
  for (const p of saved.parts) queue.push({ agentId, text: p.text, voiceId, bytes: Promise.resolve(p.bytes), turn: saved.turn, replay: true });
  void drain();
}

const queue: Item[] = [];
let current: { agentId: string; audio: HTMLAudioElement; url: string; done: () => void } | null = null;
let running = false;
/** Incrementa a cada "parar" para descartar áudios que ainda estavam sendo gerados. */
let epoch = 0;

async function play(item: Item, myEpoch: number) {
  const store = useSpeechStore.getState();
  store.setError(item.agentId, '');
  const bytes = await item.bytes;
  if (typeof bytes === 'string') {
    store.setError(item.agentId, bytes);
    return;
  }
  if (myEpoch !== epoch || bytes.byteLength === 0) return;
  if (!item.replay) remember(item, bytes);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
  const audio = new Audio(url);
  await new Promise<void>((resolve) => {
    current = { agentId: item.agentId, audio, url, done: resolve };
    store.setSpeaking(item.agentId, withoutTags(item.text));
    openVoiceWindow(item.agentId);
    audio.onended = () => resolve();
    audio.onerror = () => {
      store.setError(item.agentId, 'Não consegui tocar o áudio.');
      resolve();
    };
    audio.play().catch(() => {
      store.setError(item.agentId, 'O Windows bloqueou o som. Clique na janela e tente de novo.');
      resolve();
    });
  });
  URL.revokeObjectURL(url);
  current = null;
  useSpeechStore.getState().setSpeaking(null);
}

async function drain() {
  if (running) return;
  running = true;
  while (queue.length) {
    const item = queue.shift()!;
    await play(item, epoch);
  }
  running = false;
}

/** Coloca a resposta de um Claude na fila de falas. */
export function enqueueSpeech(agentId: string, markdown: string, voiceId: string) {
  const { speech } = splitSpeech(markdown);
  const text = speech ? speech.slice(0, MAX_SPEECH_CHARS) : speechText(markdown);
  if (!text) return;
  const bytes = limited(() => speak(text, voiceId)).catch((e: unknown) => errorMessage(e));
  queue.push({ agentId, text, voiceId, bytes, turn: turnNo.get(agentId) ?? 0 });
  void drain();
}

/** Para a fala de um Claude (ou de todos) e limpa a fila dele. */
export function stopSpeech(agentId?: string) {
  for (let i = queue.length - 1; i >= 0; i--) {
    if (!agentId || queue[i].agentId === agentId) queue.splice(i, 1);
  }
  if (current && (!agentId || current.agentId === agentId)) {
    current.audio.pause();
    current.done();
  }
  resetLive(agentId);
  if (!agentId) epoch++;
}

// ---- Prévia de voz (tela de Configurações) ----
let preview: { audio: HTMLAudioElement; url: string; done: () => void } | null = null;

export function stopPreview() {
  if (!preview) return;
  preview.audio.pause();
  preview.done();
}

/** Toca uma amostra com a voz escolhida. Devolve uma mensagem de erro, ou `null` se deu certo. */
export async function playPreview(text: string, voiceId: string, key?: string): Promise<string | null> {
  stopPreview();
  let bytes: ArrayBuffer;
  try {
    bytes = await speak(text, voiceId, key);
  } catch (e) {
    return errorMessage(e);
  }
  if (bytes.byteLength === 0) return null;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
  const audio = new Audio(url);
  let failed = false;
  await new Promise<void>((resolve) => {
    preview = { audio, url, done: resolve };
    audio.onended = () => resolve();
    audio.onerror = () => {
      failed = true;
      resolve();
    };
    audio.play().catch(() => {
      failed = true;
      resolve();
    });
  });
  URL.revokeObjectURL(url);
  preview = null;
  return failed ? 'Não consegui tocar o áudio.' : null;
}
