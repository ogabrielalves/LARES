import { create } from 'zustand';

export type Theme = 'light' | 'dark';
/** Abas das Configurações do app (o modal pode abrir direto numa delas). */
export type SettingsTab = 'aparencia' | 'comportamento' | 'integracoes' | 'componentes' | 'cofre';
/** Seções das Configurações do agente (o modal pode abrir direto numa delas). */
export type AgentSettingsTab = 'geral' | 'modelo' | 'leitura' | 'voz' | 'instr' | 'skills' | 'uso' | 'perm' | 'modo' | 'mem' | 'apps';
export type View = { name: 'agents' } | { name: 'usage' } | { name: 'schedules' } | { name: 'logs' } | { name: 'conversation'; id: string };
export type Modal = null | { name: 'new'; folderId?: string } | { name: 'folder'; id?: string; agentId?: string } | { name: 'removeFolder'; id: string } | { name: 'delete'; id: string } | { name: 'instructions'; id: string } | { name: 'voice'; id: string } | { name: 'settings'; tab?: SettingsTab } | { name: 'claudeSettings'; id: string; tab?: AgentSettingsTab };

const THEME_KEY = 'lares-theme';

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
  /** Agente aberto na tela de Agentes. */
  selected: string | null;
  /** Quantas mensagens de cada agente você já viu (o resto conta como não lido). */
  seen: Record<string, number>;
  openAgents: (id?: string) => void;
  select: (id: string | null) => void;
  markSeen: (id: string, count: number) => void;
  setTheme: (t: Theme) => void;
  openUsage: () => void;
  openSchedules: () => void;
  openLogs: () => void;
  openConversation: (id: string) => void;
  openModal: (m: Modal) => void;
  closeModal: () => void;
  /** Texto a colocar na caixa de mensagem de um agente (ex.: "/habilidade "). `n` muda a cada pedido. */
  composerFill: { id: string; text: string; n: number; append?: boolean } | null;
  fillComposer: (id: string, text: string, append?: boolean) => void;
  /** Trecho citado para responder, por agente (aparece acima da caixa de mensagem). */
  quotes: Record<string, string>;
  setQuote: (agentId: string, text: string | null) => void;
};

export const useUiStore = create<UiState>((set) => ({
  theme: initialTheme(),
  view: { name: 'agents' },
  modal: null,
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
  openUsage: () => set({ view: { name: 'usage' } }),
  openSchedules: () => set({ view: { name: 'schedules' } }),
  openLogs: () => set({ view: { name: 'logs' } }),
  openConversation: (id) => set({ view: { name: 'conversation', id }, selected: id }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  composerFill: null,
  quotes: {},
  setQuote: (agentId, text) =>
    set((s) => {
      const quotes = { ...s.quotes };
      if (text && text.trim()) quotes[agentId] = text.trim();
      else delete quotes[agentId];
      return { quotes };
    }),
  fillComposer: (id, text, append) => set((s) => ({ composerFill: { id, text, append, n: (s.composerFill?.n ?? 0) + 1 } })),
}));
