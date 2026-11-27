import { create } from 'zustand';
import { DEFAULT_VOICE_ID, VOICES } from '@/utils/voices';

const VOICE_KEY = 'claudios-voice';
const MODE_KEY = 'claudios-speech-mode';
const NOTIFY_KEY = 'claudios-notifications';
const ISLAND_KEY = 'claudios-island';

/** "summary": fala um resumo no fim. "live": fala frase por frase enquanto o Claude escreve. */
export type SpeechMode = 'summary' | 'live';

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* sem storage: vale só até fechar */
  }
};

type SettingsState = {
  /** Voz padrão dos Claudes (cada Claude pode ter a sua). */
  voiceId: string;
  speechMode: SpeechMode;
  notifications: boolean;
  /** Ilha de status no topo da tela. */
  island: boolean;
  setIsland: (on: boolean) => void;
  setVoiceId: (id: string) => void;
  setSpeechMode: (m: SpeechMode) => void;
  setNotifications: (on: boolean) => void;
};

export const useSettingsStore = create<SettingsState>((set) => ({
  voiceId: ((v) => (v && VOICES.some((x) => x.id === v) ? v : DEFAULT_VOICE_ID))(read(VOICE_KEY)),
  speechMode: read(MODE_KEY) === 'live' ? 'live' : 'summary',
  notifications: read(NOTIFY_KEY) !== 'off',
  island: read(ISLAND_KEY) !== 'off',
  setIsland: (island) => {
    write(ISLAND_KEY, island ? 'on' : 'off');
    set({ island });
  },
  setVoiceId: (voiceId) => {
    write(VOICE_KEY, voiceId);
    set({ voiceId });
  },
  setSpeechMode: (speechMode) => {
    write(MODE_KEY, speechMode);
    set({ speechMode });
  },
  setNotifications: (notifications) => {
    write(NOTIFY_KEY, notifications ? 'on' : 'off');
    set({ notifications });
  },
}));

/** Voz de um Claude: a dele, se tiver, ou a padrão. */
export const voiceFor = (agentVoiceId: string | null | undefined): string =>
  agentVoiceId && VOICES.some((v) => v.id === agentVoiceId) ? agentVoiceId : useSettingsStore.getState().voiceId;
