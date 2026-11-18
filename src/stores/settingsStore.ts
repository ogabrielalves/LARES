import { create } from 'zustand';
import { DEFAULT_VOICE_ID, VOICES } from '@/utils/voices';

const KEY = 'claudios-voice';

function loadVoice(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && VOICES.some((v) => v.id === saved)) return saved;
  } catch {
    /* sem storage: usa a padrão */
  }
  return DEFAULT_VOICE_ID;
}

type SettingsState = {
  /** Voz usada por todos os Claudes na resposta por voz. */
  voiceId: string;
  setVoiceId: (id: string) => void;
};

export const useSettingsStore = create<SettingsState>((set) => ({
  voiceId: loadVoice(),
  setVoiceId: (voiceId) => {
    try {
      localStorage.setItem(KEY, voiceId);
    } catch {
      /* ignora */
    }
    set({ voiceId });
  },
}));
