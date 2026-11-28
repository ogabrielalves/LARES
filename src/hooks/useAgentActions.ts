import { useCallback } from 'react';
import * as api from '@/services/agents';
import { forgetSpeech, stopSpeech } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { metaOf, useUsageStore } from '@/stores/usageStore';
import { useUiStore } from '@/stores/uiStore';
import type { AgentConfig, Decision, DenyReason, Instructions, ToolInput, VoiceMode } from '@/types/agent';
import { isBusy } from '@/utils/labels';

/** Ações que juntam backend + store. Os componentes usam só isto. */
export function useAgentActions() {
  const sendTo = useCallback(async (ids: string[], text: string, files: string[] = []) => {
    const { agents, pushUser, applyEvent } = useAgentsStore.getState();
    const targets = ids.filter((id) => agents[id]?.alive);
    if (targets.length === 0) return;
    pushUser(targets, text, files);
    for (const id of targets) useUsageStore.getState().add(id, metaOf(agents[id]), { userMsgs: 1 });
    try {
      // Cada Claude recebe as regras de voz só se a voz dele estiver ligada (o backend escreve as regras).
      const on: VoiceMode = useSettingsStore.getState().speechMode === 'live' ? 'live' : 'summary';
      const withVoice = targets.filter((id) => agents[id].voice.enabled);
      const plain = targets.filter((id) => !agents[id].voice.enabled);
      if (plain.length) await api.sendMessage(plain, { text, files, voice: 'off' });
      if (withVoice.length) await api.sendMessage(withVoice, { text, files, voice: on });
    } catch (e) {
      for (const id of targets) {
        applyEvent({ agentId: id, event: { type: 'error', message: api.errorMessage(e) } });
      }
    }
  }, []);

  const create = useCallback(async (config: AgentConfig) => {
    const id = crypto.randomUUID();
    const { addAgent, removeAgent } = useAgentsStore.getState();
    addAgent(id, config);
    try {
      await api.createAgent(id, config);
    } catch (e) {
      removeAgent(id);
      throw e;
    }
    return id;
  }, []);

  const remove = useCallback(async (id: string) => {
    stopSpeech(id);
    forgetSpeech(id);
    useAgentsStore.getState().removeAgent(id);
    const ui = useUiStore.getState();
    if (ui.view.name === 'conversation' && ui.view.id === id) ui.openAgents();
    if (ui.selected === id) ui.select(null);
    try {
      await api.deleteAgent(id);
    } catch {
      /* já foi removido da lista; o backend encerra o processo de qualquer forma */
    }
  }, []);

  const pause = useCallback((id: string) => {
    stopSpeech(id);
    return api.interruptAgent(id).catch(() => undefined);
  }, []);
  const pauseAll = useCallback(() => {
    stopSpeech();
    return api.interruptAll().catch(() => undefined);
  }, []);

  const respond = useCallback(
    async (
      id: string,
      requestId: string,
      allow: boolean,
      opts?: { updatedInput?: ToolInput; reason?: DenyReason; always?: boolean; decision?: Decision },
    ) => {
      const { clearPermission, addDecision } = useAgentsStore.getState();
      clearPermission(id);
      if (opts?.decision) addDecision(id, opts.decision);
      try {
        await api.respondPermission({ id, requestId, allow, ...opts });
      } catch {
        /* o agente pode ter encerrado */
      }
    },
    [],
  );

  const applyInstructions = useCallback(async (id: string, p: Instructions | null) => {
    useAgentsStore.getState().setInstructions(id, p);
    try {
      await api.setInstructions([id], p ? p.text : null);
    } catch {
      /* o agente pode ter encerrado */
    }
  }, []);

  const configure = useCallback(async (id: string, patch: Pick<AgentConfig, 'model' | 'effort'>) => {
    useAgentsStore.getState().setConfig(id, patch);
    try {
      await api.configureAgent(id, patch.model, patch.effort);
    } catch {
      /* o agente pode ter encerrado */
    }
  }, []);

  const compact = useCallback(async (id: string) => {
    const { agents, setCompacting, applyEvent } = useAgentsStore.getState();
    if (!agents[id]?.alive || agents[id].compacting) return;
    setCompacting(id, true);
    try {
      await api.compactAgent(id);
    } catch (e) {
      setCompacting(id, false);
      applyEvent({ agentId: id, event: { type: 'error', message: api.errorMessage(e) } });
    }
  }, []);

  const clear = useCallback(async (id: string) => {
    const { agents, applyEvent } = useAgentsStore.getState();
    if (!agents[id]?.alive) return;
    try {
      await api.clearAgent(id);
    } catch (e) {
      applyEvent({ agentId: id, event: { type: 'error', message: api.errorMessage(e) } });
    }
  }, []);

  /** Pede o detalhamento do contexto (local, sem custo). Só com o agente parado, para não entrar na fila de uma tarefa. */
  const refreshContext = useCallback(async (id: string) => {
    const { agents, setContextLoading } = useAgentsStore.getState();
    const a = agents[id];
    if (!a?.alive || a.contextLoading || a.compacting || isBusy(a.status)) return;
    setContextLoading(id, true);
    try {
      await api.contextReport(id);
    } catch {
      setContextLoading(id, false);
    }
  }, []);

  return { refreshContext, sendTo, create, remove, pause, pauseAll, respond, applyInstructions, configure, compact, clear };
}
