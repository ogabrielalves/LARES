import { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useAgentActions } from '@/hooks/useAgentActions';
import { onIslandAction, onIslandReady, sendIslandState, type IslandAgent, type IslandState } from '@/services/island';
import { useAgentsStore } from '@/stores/agentsStore';
import { statusKind, statusPhrase } from '@/utils/agentState';
import { useSettingsStore } from '@/stores/settingsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { avatarBlinkSrc, avatarSrc, plainText, summarizeTool, toolName } from '@/utils/labels';
import { liveDisplay } from '@/utils/voiceStyle';

function lastTool(a: Agent) {
  for (let i = a.items.length - 1; i >= 0; i--) {
    const it = a.items[i];
    if (it.kind === 'tool') return it;
  }
  return null;
}

/** Resumo de um Claude para a ilha (o que ele está fazendo, em uma linha). */
export function islandAgent(a: Agent): IslandAgent {
  const tool = lastTool(a);
  const now = Date.now();
  const kind = statusKind(a, now);
  const label = statusPhrase(a, kind, now);
  let detail = '';
  switch (a.status) {
    case 'thinking': {
      const live = liveDisplay(a.streaming);
      detail = live ? plainText(live).slice(-160) : a.task;
      break;
    }
    case 'runningTool':
      detail = tool ? `${toolName(tool.name)}: ${summarizeTool(tool.name, tool.input)}` : a.task;
      break;
    case 'waitingUser':
      detail = a.permission?.description ?? (a.permission ? toolName(a.permission.toolName) : '');
      break;
    case 'done':
      detail = plainText(a.lastText);
      break;
    case 'error':
      detail = [...a.items].reverse().find((i) => i.kind === 'error')?.text ?? '';
      break;
    case 'paused':
      detail = 'Você interrompeu o que ele estava fazendo.';
      break;
    case 'idle':
      detail = 'Esperando uma mensagem.';
      break;
  }
  return {
    id: a.id,
    name: a.config.name,
    color: a.config.color,
    engine: a.config.engine ?? 'claude',
    avatar: avatarSrc(a.config.accessory, a.config.color),
    avatarBlink: avatarBlinkSrc(a.config.accessory, a.config.color),
    status: a.status,
    kind,
    label,
    detail: detail.replace(/\s+/g, ' ').trim().slice(0, 160),
  };
}

function buildState(): IslandState {
  const { agents, order } = useAgentsStore.getState();
  return {
    enabled: useSettingsStore.getState().island,
    dock: useSettingsStore.getState().dock,
    theme: useUiStore.getState().theme,
    agents: order.map((id) => agents[id]).filter(Boolean).map(islandAgent),
  };
}

/** Na janela principal: mantém a ilha atualizada e atende os cliques dela. */
export function useIslandBridge() {
  const { pause } = useAgentActions();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = '';
    const push = () => {
      timer = undefined;
      const s = buildState();
      const key = JSON.stringify(s);
      if (key === last) return;
      last = key;
      void sendIslandState(s).catch(() => undefined);
    };
    const schedule = () => {
      if (!timer) timer = setTimeout(push, 120);
    };
    const resend = () => {
      last = '';
      schedule();
    };

    const unsubs = [useAgentsStore.subscribe(schedule), useSettingsStore.subscribe(schedule), useUiStore.subscribe(schedule)];
    const listeners = [
      onIslandReady(resend),
      onIslandAction(async (a) => {
        if (a.kind === 'pause') {
          void pause(a.id);
          return;
        }
        const ui = useUiStore.getState();
        if (a.kind === 'new') {
          ui.openAgents();
          ui.openModal({ name: 'new' });
        } else if (a.id && useAgentsStore.getState().agents[a.id]) ui.openAgents(a.id);
        else ui.openAgents();
        const w = getCurrentWindow();
        await w.unminimize().catch(() => undefined);
        await w.show().catch(() => undefined);
        await w.setFocus().catch(() => undefined);
      }),
    ];
    schedule();

    // Cronômetro do terminal, "Concluído agora" virando Online e "Inativo há X" mudam com o tempo, sem evento nenhum:
    // reenvia a cada segundo com um terminal rodando e a cada 15 s nos demais casos.
    let tick = 0;
    const clock = setInterval(() => {
      tick++;
      const fast = Object.values(useAgentsStore.getState().agents).some((a) => a.status === 'runningTool');
      if (fast || tick % 15 === 0) schedule();
    }, 1000);

    return () => {
      clearInterval(clock);
      if (timer) clearTimeout(timer);
      unsubs.forEach((u) => u());
      listeners.forEach((p) => void p.then((fn) => fn()));
    };
  }, [pause]);
}
