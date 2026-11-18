import { useEffect } from 'react';
import { getSettings, onAgentEvent } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import { enqueueSpeech } from '@/services/speaker';
import { useSettingsStore } from '@/stores/settingsStore';
import { useQuotaStore } from '@/stores/quotaStore';
import { useUiStore } from '@/stores/uiStore';
import { BoardPage } from '@/pages/Board/BoardPage';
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

  // Tema no <html>
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Eventos dos Claudes + limite de agentes vindo do backend
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void onAgentEvent((e) => {
      if (e.event.type === 'rateLimits') useQuotaStore.getState().set(e.event.fiveHour, e.event.sevenDay);
      else {
        useAgentsStore.getState().applyEvent(e);
        if (e.event.type === 'turnDone' && e.event.text) {
          const a = useAgentsStore.getState().agents[e.agentId];
          if (a?.voice.enabled) enqueueSpeech(e.agentId, e.event.text, useSettingsStore.getState().voiceId);
        }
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
      {view.name === 'board' ? <BoardPage /> : <ConversationPage id={view.id} />}
      {modal?.name === 'new' && <NewAgentPage />}
      {modal?.name === 'claudeSettings' && <ClaudeSettingsPage id={modal.id} />}
      {modal?.name === 'settings' && <SettingsPage />}
      {modal?.name === 'voice' && <VoicePage id={modal.id} />}
      {modal?.name === 'personality' && <PersonalityPage id={modal.id} />}
      {modal?.name === 'delete' && <DeleteAgentDialog id={modal.id} />}
    </>
  );
}
