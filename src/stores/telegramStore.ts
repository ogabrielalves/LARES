import { create } from 'zustand';

export type TelegramChat = { id: number; name: string; kind: 'direto' | 'grupo'; bot?: string };
/** Um bot por agente. O token fica no Cofre (`vaultId`); aqui só o que não é segredo. */
export type TelegramLink = { agentId: string; vaultId: number; botName: string; botUser: string; chats: TelegramChat[] };

const KEY = 'lares-telegram';

const load = (): TelegramLink[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((l) => l && typeof l.agentId === 'string' && Array.isArray(l.chats)) : [];
  } catch {
    return [];
  }
};

type State = {
  links: TelegramLink[];
  set: (link: TelegramLink) => void;
  removeChat: (agentId: string, chatId: number) => void;
  remove: (agentId: string) => void;
};

export const useTelegramStore = create<State>((set, get) => {
  const commit = (links: TelegramLink[]) => {
    set({ links });
    try {
      localStorage.setItem(KEY, JSON.stringify(links));
    } catch {
      /* sem storage: vale só até fechar o app */
    }
  };
  return {
    links: load(),
    set: (link) => commit([...get().links.filter((l) => l.agentId !== link.agentId), link]),
    removeChat: (agentId, chatId) => commit(get().links.map((l) => (l.agentId === agentId ? { ...l, chats: l.chats.filter((c) => c.id !== chatId) } : l))),
    remove: (agentId) => commit(get().links.filter((l) => l.agentId !== agentId)),
  };
});

/** Nome do item do Cofre que guarda o token (com espaço: não vira variável de ambiente dos agentes). */
export const vaultNameOf = (agentId: string) => `Telegram bot (${agentId.slice(0, 8)})`;
