// Fila de falas: os Claudes falam um de cada vez, na ordem em que terminam.
import { errorMessage } from '@/services/agents';
import { speak } from '@/services/voice';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import { MAX_SPEECH_CHARS, speechText } from '@/utils/speech';
import { splitSpeech, withoutTags } from '@/utils/voiceStyle';

/** Abre a janela "Conversa por voz" quando o Claude vai falar (se não houver outra janela aberta). */
function openVoiceWindow(agentId: string) {
  const agent = useAgentsStore.getState().agents[agentId];
  if (!agent?.voice.popup) return;
  const ui = useUiStore.getState();
  const open = ui.modal;
  if (open === null || open.name === 'voice') ui.openModal({ name: 'voice', id: agentId });
}

type Item = { agentId: string; text: string; voiceId: string };

const queue: Item[] = [];
let current: { agentId: string; audio: HTMLAudioElement; url: string; done: () => void } | null = null;
let running = false;
/** Incrementa a cada "parar" para descartar áudios que ainda estavam sendo gerados. */
let epoch = 0;

async function play(item: Item, myEpoch: number) {
  const store = useSpeechStore.getState();
  store.setError(item.agentId, '');
  let bytes: ArrayBuffer;
  try {
    bytes = await speak(item.text, item.voiceId);
  } catch (e) {
    store.setError(item.agentId, errorMessage(e));
    return;
  }
  if (myEpoch !== epoch || bytes.byteLength === 0) return;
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
  queue.push({ agentId, text, voiceId });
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
  if (!agentId) epoch++;
}
