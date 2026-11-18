import { create } from 'zustand';

type SpeechState = {
  /** Claude que está falando agora (ou `null`). */
  speakingId: string | null;
  /** Texto que está sendo falado agora. */
  caption: string;
  /** Último erro de voz, por Claude. */
  errors: Record<string, string>;
  setSpeaking: (id: string | null, caption?: string) => void;
  setError: (id: string, message: string) => void;
};

export const useSpeechStore = create<SpeechState>((set) => ({
  speakingId: null,
  caption: '',
  errors: {},
  setSpeaking: (speakingId, caption = '') => set({ speakingId, caption }),
  setError: (id, message) =>
    set((s) => {
      const errors = { ...s.errors };
      if (message) errors[id] = message;
      else delete errors[id];
      return { errors };
    }),
}));
