// Ilha de status e dock lateral: conversa entre a janela principal e as janelinhas flutuantes.
import { invoke } from '@tauri-apps/api/core';
import { emitTo, listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AgentColor, AgentStatus, Engine } from '@/types/agent';
import type { StatusKind } from '@/utils/agentState';

export const ISLAND_LABEL = 'island';
export const DOCK_LABEL = 'dock';
const MAIN_LABEL = 'main';

export type IslandAgent = {
  id: string;
  name: string;
  color: AgentColor;
  /** Programa que roda o agente (Claude ou DeepSeek). */
  engine: Engine;
  avatar: string;
  /** Mesma imagem com os olhos fechados: pisca ao passar o mouse. */
  avatarBlink: string;
  status: AgentStatus;
  /** Um dos 13 estados do agente (forma e cor do indicador). */
  kind: StatusKind;
  /** Texto curto do estado ("Terminal · 00:42", "Esperando você"...). */
  label: string;
  /** Uma linha sobre o que ele está fazendo. */
  detail: string;
};

export type IslandState = {
  /** Ilha no topo da tela ligada. */
  enabled: boolean;
  /** Dock lateral ligado. */
  dock: boolean;
  /** Tema escolhido no app (a ilha e o dock seguem o mesmo). */
  theme: 'light' | 'dark';
  agents: IslandAgent[];
};

export type IslandAction = { kind: 'open'; id?: string } | { kind: 'pause'; id: string } | { kind: 'new' };

/** Janela principal -> ilha e dock: estado atual. */
export const sendIslandState = (s: IslandState) =>
  Promise.allSettled([emitTo(ISLAND_LABEL, 'island://state', s), emitTo(DOCK_LABEL, 'island://state', s)]);
export const onIslandState = (h: (s: IslandState) => void): Promise<UnlistenFn> =>
  listen<IslandState>('island://state', (e) => h(e.payload));

/** Ilha/dock -> janela principal: "acabei de abrir, me mande o estado". */
export const requestIslandState = () => emitTo(MAIN_LABEL, 'island://ready', null);
export const onIslandReady = (h: () => void): Promise<UnlistenFn> => listen('island://ready', () => h());

/** Ilha/dock -> janela principal: abrir conversa, pausar ou criar um Claude. */
export const sendIslandAction = (a: IslandAction) => emitTo(MAIN_LABEL, 'island://action', a);
export const onIslandAction = (h: (a: IslandAction) => void): Promise<UnlistenFn> =>
  listen<IslandAction>('island://action', (e) => h(e.payload));

/** Posiciona e redimensiona a própria janela (ilha ou dock) numa chamada só, em pixels físicos. */
export const placeOverlay = (x: number, y: number, width: number, height: number) =>
  invoke<void>('place_overlay', {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  });

/** O mouse está em cima desta janela (posição real, não depende do "mouseleave")? */
export const cursorInside = () => invoke<boolean>('overlay_cursor_inside');

/**
 * Enquanto `active`, confere a cada 250 ms se o mouse ainda está na janela e chama `onOut` quando sai.
 * Devolve a função que para de conferir.
 */
export function watchCursorOut(onOut: () => void): () => void {
  let stop = false;
  const tick = async () => {
    if (stop) return;
    const inside = await cursorInside().catch(() => true);
    if (stop) return;
    if (!inside) onOut();
    else setTimeout(() => void tick(), 250);
  };
  setTimeout(() => void tick(), 250);
  return () => {
    stop = true;
  };
}

/** Lugar de "escondido" (fora de todas as telas). */
export const hideOverlay = () => placeOverlay(-32000, -32000, 1, 1);
