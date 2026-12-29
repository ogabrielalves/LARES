import { readerModelName } from '@/utils/reader';
import { useCallback } from 'react';
import { engineName } from '@/components/atoms/EngineIcon';
import * as api from '@/services/agents';
import { forgetSpeech, stopSpeech } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { metaOf, useUsageStore } from '@/stores/usageStore';
import { vaultDelete } from '@/services/vault';
import { useScheduleStore } from '@/stores/scheduleStore';
import { useRoutinesStore } from '@/stores/routinesStore';
import { useFoldersStore } from '@/stores/foldersStore';
import { useTelegramStore } from '@/stores/telegramStore';
import { useUiStore } from '@/stores/uiStore';
import type { AgentConfig, Decision, DenyReason, Instructions, PermissionMode, ReaderConfig, ToolInput, VoiceMode } from '@/types/agent';
import { buildHandoff, withHandoff } from '@/utils/handoff';
import { isBusy, modeLabel } from '@/utils/labels';

/** Ações que juntam backend + store. Os componentes usam só isto. */
export function useAgentActions() {
  const sendTo = useCallback(async (ids: string[], text: string, files: string[] = [], hidden = false) => {
    const { agents, pushUser, applyEvent } = useAgentsStore.getState();
    const targets = ids.filter((id) => agents[id]?.alive);
    if (targets.length === 0) return;
    pushUser(targets, text, files, hidden);
    for (const id of targets) useUsageStore.getState().add(id, metaOf(agents[id]), { userMsgs: 1 });
    try {
      // Cada Claude recebe as regras de voz só se a voz dele estiver ligada (o backend escreve as regras).
      const on: VoiceMode = useSettingsStore.getState().speechMode === 'live' ? 'live' : 'summary';
      // Quem acabou de trocar de cérebro recebe antes o resumo da conversa (sozinho, uma vez).
      const handoff = targets.filter((id) => agents[id].handoff);
      for (const id of handoff) {
        await api.sendMessage([id], { text: withHandoff(agents[id].handoff, text), files, voice: agents[id].voice.enabled ? on : 'off' });
        useAgentsStore.getState().setHandoff(id, null);
      }
      const rest = targets.filter((id) => !agents[id].handoff);
      const withVoice = rest.filter((id) => agents[id].voice.enabled);
      const plain = rest.filter((id) => !agents[id].voice.enabled);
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
    useRoutinesStore.getState().dropAgent(id);
    useFoldersStore.getState().move(id, null);
    useScheduleStore.getState().dropAgent(id);
    const tg = useTelegramStore.getState().links.find((l) => l.agentId === id);
    if (tg) {
      useTelegramStore.getState().remove(id);
      void vaultDelete(tg.vaultId).catch(() => undefined); // o token do bot sai do Cofre junto
    }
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

  /** Troca o programa (Claude, DeepSeek, OpenCode) e o modelo sem perder a conversa. Toda troca é igual:
   *  sessão nova, e o novo cérebro recebe um resumo da conversa junto da próxima mensagem. */
  const switchEngine = useCallback(async (id: string, patch: Pick<AgentConfig, 'engine' | 'model' | 'effort'> & Partial<Pick<AgentConfig, 'permissionMode'>>) => {
    const { agents, setConfig, setHandoff, addNotice, applyEvent } = useAgentsStore.getState();
    const a = agents[id];
    if (!a) return;
    stopSpeech(id);
    setConfig(id, patch);
    const config = { ...a.config, ...patch };
    try {
      await api.switchEngine(id, config);
      // Refeito do chat a cada troca (já inclui o que um resumo anterior ainda não entregue diria).
      setHandoff(id, buildHandoff(a.items));
      if (a.instructions) await api.setInstructions([id], a.instructions.text);
      addNotice(id, `Cérebro trocado para ${engineName(patch.engine)}.`);
    } catch (e) {
      applyEvent({ agentId: id, event: { type: 'error', message: `Não consegui trocar o cérebro: ${api.errorMessage(e)}` } });
    }
  }, []);

  const changeMode = useCallback(async (id: string, permissionMode: PermissionMode) => {
    const { agents, setConfig, restoreSession, forgetSession, addNotice, applyEvent } = useAgentsStore.getState();
    const a = agents[id];
    if (!a || isBusy(a.status)) return;
    stopSpeech(id);
    setConfig(id, { permissionMode });
    const { sessionId, contextUsed, costUsd } = a;
    try {
      const resumed = await api.setPermissionMode(id, { ...a.config, permissionMode }, sessionId);
      if (resumed) restoreSession(id, { sessionId, contextUsed, costUsd });
      else forgetSession(id);
      if (a.instructions) await api.setInstructions([id], a.instructions.text);
      addNotice(id, `Modo de trabalho: ${modeLabel(permissionMode)}.`);
    } catch (e) {
      setConfig(id, { permissionMode: a.config.permissionMode });
      applyEvent({ agentId: id, event: { type: 'error', message: `Não consegui mudar o modo de trabalho: ${api.errorMessage(e)}` } });
    }
  }, []);

  /** Liga, troca ou desliga o modelo de leitura: o processo reinicia retomando a conversa. */
  const changeReader = useCallback(async (id: string, reader: ReaderConfig | null) => {
    const { agents, setConfig, restoreSession, forgetSession, addNotice, applyEvent } = useAgentsStore.getState();
    const a = agents[id];
    if (!a || isBusy(a.status)) return;
    stopSpeech(id);
    setConfig(id, { reader });
    const { sessionId, contextUsed, costUsd } = a;
    try {
      const resumed = await api.setPermissionMode(id, { ...a.config, reader }, sessionId);
      if (resumed) restoreSession(id, { sessionId, contextUsed, costUsd });
      else forgetSession(id);
      if (a.instructions) await api.setInstructions([id], a.instructions.text);
      addNotice(id, reader ? `Leitura: ${readerModelName(reader.model)}.` : 'Leitura desligada.');
    } catch (e) {
      setConfig(id, { reader: a.config.reader ?? null });
      applyEvent({ agentId: id, event: { type: 'error', message: `Não consegui mudar a Leitura: ${api.errorMessage(e)}` } });
    }
  }, []);

  /** Tenta de novo carregar o Cofre nesta sessão. A resposta chega como evento (`vault`). */
  const retryVault = useCallback(async (id: string) => {
    const { applyEvent } = useAgentsStore.getState();
    applyEvent({ agentId: id, event: { type: 'vault', state: 'pending', detail: 'Tentando carregar o Cofre de novo…' } });
    try {
      await api.vaultRetry(id);
    } catch (e) {
      applyEvent({ agentId: id, event: { type: 'vault', state: 'failed', detail: api.errorMessage(e) } });
    }
  }, []);

  /** Pergunta paralela (/btw): a tarefa do agente segue rodando e a resposta chega ao lado, no chat. */
  const askBtw = useCallback(async (id: string, question: string) => {
    const { agents, addBtw, resolveBtw } = useAgentsStore.getState();
    const a = agents[id];
    if (!a?.alive || !question.trim()) return;
    const itemId = addBtw(id, question);
    try {
      resolveBtw(id, itemId, 'done', await api.btwAsk(a.config, a.sessionId ?? '', question));
    } catch (e) {
      resolveBtw(id, itemId, 'error', api.errorMessage(e));
    }
  }, []);

  /** Interrompe a tarefa e manda a mensagem logo depois (o Claude Code a recebe depois da interrupção). */
  const interruptAndSend = useCallback(async (id: string, text: string, files: string[] = []) => {
    stopSpeech(id);
    await api.interruptAgent(id).catch(() => undefined);
    await sendTo([id], text, files);
  }, [sendTo]);

  /** Cria outro agente igual a este (mesma pasta, modelo, instruções e voz), com o nome seguido de um número. */
  const duplicate = useCallback(async (id: string) => {
    const { agents, setVoice } = useAgentsStore.getState();
    const a = agents[id];
    if (!a) return null;
    const names = new Set(Object.values(agents).map((x) => x.config.name));
    const base = a.config.name.replace(/\s+\d+$/, '');
    let n = 2;
    while (names.has(`${base} ${n}`)) n++;
    const newId = await create({ ...a.config, name: `${base} ${n}` });
    if (a.instructions) await applyInstructions(newId, a.instructions);
    setVoice(newId, a.voice);
    const folders = useFoldersStore.getState();
    folders.move(newId, folders.of[id] ?? null);
    useUiStore.getState().select(newId);
    return newId;
  }, [create, applyInstructions]);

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

  return { retryVault, askBtw, interruptAndSend, duplicate, refreshContext, sendTo, create, remove, pause, pauseAll, respond, applyInstructions, configure, switchEngine, changeMode, changeReader, compact, clear };
}
