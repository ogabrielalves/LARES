import { useEffect } from 'react';
import { getSettings, onAgentEvent } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import { endTurnLive, feedLive, flushLive } from '@/services/liveSpeech';
import { notify } from '@/services/notify';
import { deepseekBalance } from '@/services/deepseek';
import { endSpeechTurn, enqueueSpeech } from '@/services/speaker';
import { useSettingsStore, voiceFor } from '@/stores/settingsStore';
import { plainText } from '@/utils/labels';
import { useQuotaStore } from '@/stores/quotaStore';
import { useUiStore } from '@/stores/uiStore';
import { useIslandBridge } from '@/hooks/useIslandBridge';
import { AgentsPage } from '@/pages/Agents/AgentsPage';
import { BoardPage } from '@/pages/Board/BoardPage';
import { UsagePage } from '@/pages/Usage/UsagePage';
import { ConversationPage } from '@/pages/Conversation/ConversationPage';
import { DeleteAgentDialog } from '@/pages/DeleteAgent/DeleteAgentDialog';
import { ClaudeSettingsPage } from '@/pages/ClaudeSettings/ClaudeSettingsPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { VoicePage } from '@/pages/Voice/VoicePage';
import { PersonalityPage } from '@/pages/Personality/PersonalityPage';
import { NewAgentPage } from '@/pages/NewAgent/NewAgentPage';

export function App() {
  const theme = useUiStore((s) => s.theme);
  const view = useUiStore((s) => s.view);
  const modal = useUiStore((s) => s.modal);
  useIslandBridge();

  // Tema no <html>
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Eventos dos Claudes + limite de agentes vindo do backend
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void onAgentEvent((e) => {
      const ev = e.event;
      if (ev.type === 'rateLimits') {
        useQuotaStore.getState().set(ev.fiveHour, ev.sevenDay);
        return;
      }
      useAgentsStore.getState().applyEvent(e);
      const a = useAgentsStore.getState().agents[e.agentId];
      if (!a) return;
      const voice = voiceFor(a.voice.voiceId);
      const live = a.voice.enabled && useSettingsStore.getState().speechMode === 'live';
      switch (ev.type) {
        case 'textDelta': {
          const chunk = live ? feedLive(e.agentId, a.streaming) : null;
          if (chunk) enqueueSpeech(e.agentId, chunk, voice);
          break;
        }
        case 'assistant': {
          if (live && ev.blocks.some((b) => b.kind === 'text')) {
            const rest = flushLive(e.agentId);
            if (rest) enqueueSpeech(e.agentId, rest, voice);
          }
          break;
        }
        case 'turnDone': {
          const spokeLive = live ? endTurnLive(e.agentId) : false;
          if (a.voice.enabled && ev.text && !spokeLive) enqueueSpeech(e.agentId, ev.text, voice);
          endSpeechTurn(e.agentId);
          // DeepSeek: mede o gasto da resposta pela queda do saldo (a conta leva um instante para atualizar).
          if (a.config.engine === 'deepseek') {
            const model = a.config.model;
            window.setTimeout(() => void deepseekBalance(model).catch(() => undefined), 3000);
          }
          void notify(`${a.config.name} terminou`, plainText(a.lastText) || 'Tarefa concluída.');
          break;
        }
        case 'permission':
          void notify(`${a.config.name} precisa de você`, ev.description ?? ev.toolName);
          break;
        case 'error':
          void notify(`${a.config.name} teve um erro`, ev.message);
          break;
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    void getSettings()
      .then((s) => useAgentsStore.getState().setMaxAgents(s.maxAgents))
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return (
    <>
      {view.name === 'agents' && <AgentsPage />}
      {view.name === 'board' && <BoardPage />}
      {view.name === 'usage' && <UsagePage />}
      {view.name === 'conversation' && <ConversationPage id={view.id} />}
      {modal?.name === 'new' && <NewAgentPage />}
      {modal?.name === 'claudeSettings' && <ClaudeSettingsPage id={modal.id} />}
      {modal?.name === 'settings' && <SettingsPage />}
      {modal?.name === 'voice' && <VoicePage id={modal.id} />}
      {modal?.name === 'personality' && <PersonalityPage id={modal.id} />}
      {modal?.name === 'delete' && <DeleteAgentDialog id={modal.id} />}
    </>
  );
}
