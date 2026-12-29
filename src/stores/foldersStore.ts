// Pastas de agentes (só organização da lista: não muda a pasta do projeto de ninguém).
import { create } from 'zustand';
import type { AgentColor } from '@/types/agent';

export const FOLDER_COLORS: { id: AgentColor; name: string }[] = [
  { id: 'azul', name: 'Azul' },
  { id: 'roxo', name: 'Roxo' },
  { id: 'turquesa', name: 'Turquesa' },
  { id: 'verde', name: 'Verde' },
  { id: 'laranja', name: 'Laranja' },
  { id: 'rosa', name: 'Rosa' },
];

export type Folder = { id: string; name: string; color: AgentColor; open: boolean };

type Saved = {
  folders: Folder[];
  /** Agente → pasta. Quem não está aqui fica "Sem pasta". */
  of: Record<string, string>;
};

const KEY = 'lares-folders';

const load = (): Saved => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && Array.isArray(v.folders) && v.of && typeof v.of === 'object') {
      return { folders: v.folders.filter((f: Folder) => f && typeof f.id === 'string' && typeof f.name === 'string'), of: v.of };
    }
  } catch {
    /* ilegível: começa sem pastas */
  }
  return { folders: [], of: {} };
};

type State = Saved & {
  add: (name: string, color: AgentColor) => string;
  edit: (id: string, name: string, color: AgentColor) => void;
  /** Tira a pasta; os agentes dela ficam sem pasta. */
  remove: (id: string) => void;
  toggle: (id: string) => void;
  setAllOpen: (open: boolean) => void;
  /** Põe o agente numa pasta, ou em nenhuma (`null`). */
  move: (agentId: string, folderId: string | null) => void;
};

export const useFoldersStore = create<State>((set, get) => {
  const commit = (patch: Partial<Saved>) => {
    set(patch);
    try {
      const { folders, of } = get();
      localStorage.setItem(KEY, JSON.stringify({ folders, of }));
    } catch {
      /* sem storage: vale só até fechar o app */
    }
  };
  return {
    ...load(),
    add: (name, color) => {
      const id = crypto.randomUUID();
      commit({ folders: [...get().folders, { id, name, color, open: true }] });
      return id;
    },
    edit: (id, name, color) => commit({ folders: get().folders.map((f) => (f.id === id ? { ...f, name, color } : f)) }),
    remove: (id) =>
      commit({
        folders: get().folders.filter((f) => f.id !== id),
        of: Object.fromEntries(Object.entries(get().of).filter(([, f]) => f !== id)),
      }),
    toggle: (id) => commit({ folders: get().folders.map((f) => (f.id === id ? { ...f, open: !f.open } : f)) }),
    setAllOpen: (open) => commit({ folders: get().folders.map((f) => ({ ...f, open })) }),
    move: (agentId, folderId) => {
      const { [agentId]: _old, ...of } = get().of;
      commit({ of: folderId ? { ...of, [agentId]: folderId } : of });
    },
  };
});
