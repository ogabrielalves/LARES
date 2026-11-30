import { create } from 'zustand';
import { DEFAULT_VOICE_ID, REPLACED_VOICES, VOICES } from '@/utils/voices';

/** Chave antiga da "voz padrão" (não existe mais); só serve de ponto de partida para Claudes novos. */
const LEGACY_VOICE_KEY = 'lares-voice';
const MODE_KEY = 'lares-speech-mode';
const NOTIFY_KEY = 'lares-notifications';
const ISLAND_KEY = 'lares-island';
const DOCK_KEY = 'lares-dock';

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

const isVoice = (id: string | null | undefined): id is string => !!id && VOICES.some((v) => v.id === id);

type SettingsState = {
  speechMode: SpeechMode;
  notifications: boolean;
  /** Ilha de status no topo da tela. */
  island: boolean;
  setIsland: (on: boolean) => void;
  /** Dock de Claudes na lateral direita da tela. */
  dock: boolean;
  setDock: (on: boolean) => void;
  setSpeechMode: (m: SpeechMode) => void;
  setNotifications: (on: boolean) => void;
};

export const useSettingsStore = create<SettingsState>((set) => ({
  speechMode: read(MODE_KEY) === 'live' ? 'live' : 'summary',
  notifications: read(NOTIFY_KEY) !== 'off',
  island: read(ISLAND_KEY) !== 'off',
  dock: read(DOCK_KEY) !== 'off',
  setDock: (dock) => {
    write(DOCK_KEY, dock ? 'on' : 'off');
    set({ dock });
  },
  setIsland: (island) => {
    write(ISLAND_KEY, island ? 'on' : 'off');
    set({ island });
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

/** Voz com que um Claude novo começa (cada Claude escolhe a sua depois). */
export const initialVoiceId = (): string => {
  return voiceFor(read(LEGACY_VOICE_KEY));
};

/** Voz de um Claude (se a dele não existir mais, usa a primeira da lista). */
export const voiceFor = (agentVoiceId: string | null | undefined): string => {
  const id = (agentVoiceId && REPLACED_VOICES[agentVoiceId]) || agentVoiceId;
  return isVoice(id) ? id : DEFAULT_VOICE_ID;
};
