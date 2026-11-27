// Ilha de status: conversa entre a janela principal e a janelinha do topo da tela.
import { emitTo, listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AgentColor, AgentStatus } from '@/types/agent';

export const ISLAND_LABEL = 'island';
const MAIN_LABEL = 'main';

export type IslandAgent = {
  id: string;
  name: string;
  color: AgentColor;
  avatar: string;
  status: AgentStatus;
  /** Rótulo curto do status ("Usando terminal", "Precisa de você"...). */
  label: string;
  /** Uma linha sobre o que ele está fazendo. */
  detail: string;
};

export type IslandState = { enabled: boolean; agents: IslandAgent[] };

export type IslandAction = { kind: 'open'; id?: string } | { kind: 'pause'; id: string };

/** Janela principal -> ilha: estado atual. */
export const sendIslandState = (s: IslandState) => emitTo(ISLAND_LABEL, 'island://state', s);
export const onIslandState = (h: (s: IslandState) => void): Promise<UnlistenFn> =>
  listen<IslandState>('island://state', (e) => h(e.payload));

/** Ilha -> janela principal: "acabei de abrir, me mande o estado". */
export const requestIslandState = () => emitTo(MAIN_LABEL, 'island://ready', null);
export const onIslandReady = (h: () => void): Promise<UnlistenFn> => listen('island://ready', () => h());

/** Ilha -> janela principal: abrir conversa ou pausar. */
export const sendIslandAction = (a: IslandAction) => emitTo(MAIN_LABEL, 'island://action', a);
export const onIslandAction = (h: (a: IslandAction) => void): Promise<UnlistenFn> =>
  listen<IslandAction>('island://action', (e) => h(e.payload));
