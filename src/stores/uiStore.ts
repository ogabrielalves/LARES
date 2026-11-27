import { create } from 'zustand';

export type Theme = 'light' | 'dark';
export type View = { name: 'agents' } | { name: 'board' } | { name: 'usage' } | { name: 'conversation'; id: string };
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
  /** Agente aberto na tela de Agentes. */
  selected: string | null;
  /** Quantas mensagens de cada agente você já viu (o resto conta como não lido). */
  seen: Record<string, number>;
  openAgents: (id?: string) => void;
  select: (id: string | null) => void;
  markSeen: (id: string, count: number) => void;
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
  view: { name: 'agents' },
  modal: null,
  target: 'all',
  selected: null,
  seen: {},

  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignora */
    }
    set({ theme });
  },
  openAgents: (id) => set((s) => ({ view: { name: 'agents' }, selected: id ?? s.selected })),
  select: (selected) => set({ selected }),
  markSeen: (id, count) => set((s) => (s.seen[id] === count ? s : { seen: { ...s.seen, [id]: count } })),
  openBoard: () => set({ view: { name: 'board' } }),
  openUsage: () => set({ view: { name: 'usage' } }),
  openConversation: (id) => set({ view: { name: 'conversation', id }, selected: id }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setTarget: (target) => set({ target }),
}));
