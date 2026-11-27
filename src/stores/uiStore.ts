import { create } from 'zustand';

export type Theme = 'light' | 'dark';
export type View = { name: 'board' } | { name: 'usage' } | { name: 'conversation'; id: string };
export type Modal = null | { name: 'new' } | { name: 'delete'; id: string } | { name: 'personality'; id: string } | { name: 'voice'; id: string } | { name: 'settings' } | { name: 'claudeSettings'; id: string };

const THEME_KEY = 'claudios-theme';

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* sem storage: segue o sistema */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

type UiState = {
  theme: Theme;
  view: View;
  modal: Modal;
  /** Destino do compositor do quadro: 'all' ou o id de um Claude. */
  target: string;
  setTheme: (t: Theme) => void;
  openBoard: () => void;
  openUsage: () => void;
  openConversation: (id: string) => void;
  openModal: (m: Modal) => void;
  closeModal: () => void;
  setTarget: (t: string) => void;
};

export const useUiStore = create<UiState>((set) => ({
  theme: initialTheme(),
  view: { name: 'board' },
  modal: null,
  target: 'all',

  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignora */
    }
    set({ theme });
  },
  openBoard: () => set({ view: { name: 'board' } }),
  openUsage: () => set({ view: { name: 'usage' } }),
  openConversation: (id) => set({ view: { name: 'conversation', id } }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setTarget: (target) => set({ target }),
}));
