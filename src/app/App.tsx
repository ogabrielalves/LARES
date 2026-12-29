import { useEffect, useRef } from 'react';
import { onAgentEvent } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import type { AgentEnvelope } from '@/types/agent';
import { endTurnLive, feedLive, flushLive } from '@/services/liveSpeech';
import { notify } from '@/services/notify';
import { deepseekBalance } from '@/services/deepseek';
import { endSpeechTurn, enqueueSpeech } from '@/services/speaker';
import { useSettingsStore, voiceFor } from '@/stores/settingsStore';
import { plainText } from '@/utils/labels';
import { useQuotaStore } from '@/stores/quotaStore';
import { metaOf, useUsageStore } from '@/stores/usageStore';
import { useToolUsageStore } from '@/stores/toolUsageStore';
import { estTokens, isRepeatRead, toolKey } from '@/utils/toolUsage';
import { useUiStore } from '@/stores/uiStore';
import { useAgentBridge } from '@/hooks/useAgentBridge';
import { useIslandBridge } from '@/hooks/useIslandBridge';
import { restoreAgents, usePersistence } from '@/hooks/usePersistence';
import { useScheduler } from '@/hooks/useScheduler';
import { useRoutineScheduler } from '@/hooks/useRoutineScheduler';
import { useTelegramBridge } from '@/hooks/useTelegramBridge';
import { AgentsPage } from '@/pages/Agents/AgentsPage';
import { UsagePage } from '@/pages/Usage/UsagePage';
import { SchedulesPage } from '@/pages/Schedules/SchedulesPage';
import { LogsPage } from '@/pages/Logs/LogsPage';
import { ConversationPage } from '@/pages/Conversation/ConversationPage';
import { DeleteAgentDialog } from '@/pages/DeleteAgent/DeleteAgentDialog';
import { ClaudeSettingsPage } from '@/pages/ClaudeSettings/ClaudeSettingsPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { VoicePage } from '@/pages/Voice/VoicePage';
import { InstructionsPage } from '@/pages/Instructions/InstructionsPage';
import { FolderDialog, RemoveFolderDialog } from '@/components/organisms/Folders';
import { TextMenu } from '@/components/molecules/TextMenu/TextMenu';
import { Splash } from '@/components/organisms/Splash';
import { NewAgentPage } from '@/pages/NewAgent/NewAgentPage';

/** Posição de cada tela na barra lateral: a animação vai para a direita ao descer, para a esquerda ao subir. */
const VIEW_ORDER: Record<string, number> = { agents: 0, conversation: 0, usage: 1, schedules: 2 };

export function App() {
  const theme = useUiStore((s) => s.theme);
  const view = useUiStore((s) => s.view);
  const modal = useUiStore((s) => s.modal);
  const seenView = useRef(view.name);
  const dir = VIEW_ORDER[view.name] > VIEW_ORDER[seenView.current] ? 'r' : VIEW_ORDER[view.name] < VIEW_ORDER[seenView.current] ? 'l' : undefined;
  useEffect(() => {
    seenView.current = view.name;
  }, [view.name]);
  useIslandBridge();
  useAgentBridge();
  usePersistence();
  useRoutineScheduler();
  useScheduler();
  useTelegramBridge();

  // Tema no <html>
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Eventos dos agentes vindos do backend
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    const process = (e: AgentEnvelope): void => {
      const ev = e.event;
      if (ev.type === 'rateLimits') {
        useQuotaStore.getState().set(ev.fiveHour, ev.sevenDay);
        return;
      }
      // Custo do Claude e do OpenCode: o total da sessão vem acumulado; o que conta é quanto subiu neste turno.
      const prevCost = useAgentsStore.getState().agents[e.agentId]?.costUsd ?? 0;
      useAgentsStore.getState().applyEvent(e);
      const a = useAgentsStore.getState().agents[e.agentId];
      if (!a) return;
      // O que cada ferramenta pôs no contexto (e as leituras repetidas de arquivo que não mudou).
      if (ev.type === 'toolResult') {
        const tool = a.items.find((it) => it.kind === 'tool' && it.toolUseId === ev.toolUseId);
        if (tool?.kind === 'tool')
          useToolUsageStore.getState().add(toolKey(tool.name, tool.input), estTokens(ev.content), isRepeatRead(a.items, ev.toolUseId, ev.content));
      }
      if (ev.type === 'turnUsage') {
        // DeepSeek: o gasto vem da queda do saldo (abaixo), não do turno.
        const cumulative = a.config.engine !== 'deepseek';
        const cost = cumulative && ev.costUsd != null ? (ev.costUsd >= prevCost ? ev.costUsd - prevCost : ev.costUsd) : 0;
        useUsageStore.getState().add(e.agentId, metaOf(a), {
          cost,
          input: ev.input,
          output: ev.output,
          cacheRead: ev.cacheRead,
          cacheCreation: ev.cacheCreation,
        });
      }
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
          if (ev.ok) useUsageStore.getState().add(e.agentId, metaOf(a), { doneMsgs: 1 });
          // DeepSeek: mede o gasto da resposta pela queda do saldo (a conta leva um instante para atualizar).
          if (a.config.engine === 'deepseek') {
            const model = a.config.model;
            const meta = metaOf(a);
            window.setTimeout(
              () =>
                void deepseekBalance(model)
                  .then((b) => {
                    if (b.spent && b.currency === 'USD') useUsageStore.getState().add(e.agentId, meta, { cost: b.spent });
                  })
                  .catch(() => undefined),
              3000,
            );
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
    };
    // Os pedacinhos de texto chegam em enxurrada: juntamos uns 50 ms deles para a tela refazer o chat uma vez só.
    const pending = new Map<string, { text: string; timer: number }>();
    const flush = (agentId: string) => {
      const p = pending.get(agentId);
      if (!p) return;
      window.clearTimeout(p.timer);
      pending.delete(agentId);
      process({ agentId, event: { type: 'textDelta', text: p.text } });
    };
    const dispatch = (e: AgentEnvelope) => {
      if (e.event.type === 'textDelta') {
        const p = pending.get(e.agentId);
        if (p) p.text += e.event.text;
        else pending.set(e.agentId, { text: e.event.text, timer: window.setTimeout(() => flush(e.agentId), 50) });
        return;
      }
      flush(e.agentId);
      process(e);
    };
    void onAgentEvent(dispatch).then((fn) => {
      if (cancelled) fn();
      else {
        unlisten = fn;
        // Só depois de ouvir os eventos: os Claudes guardados voltam a rodar.
        void restoreAgents();
      }
    });
    return () => {
      cancelled = true;
      unlisten?.();
      pending.forEach((p) => window.clearTimeout(p.timer));
    };
  }, []);

  return (
    <>
      {/* Agentes fica sempre montada (só escondida): voltar para ela não refaz a lista e o chat. */}
      <div className="view" data-dir={view.name === 'agents' ? dir : undefined} hidden={view.name !== 'agents'}>
        <AgentsPage />
      </div>
      <div key={view.name} className="view" data-dir={dir} hidden={view.name === 'agents'}>
        {view.name === 'usage' && <UsagePage />}
        {view.name === 'schedules' && <SchedulesPage />}
        {view.name === 'logs' && <LogsPage />}
        {view.name === 'conversation' && <ConversationPage id={view.id} />}
      </div>
      {modal?.name === 'new' && <NewAgentPage folderId={modal.folderId} />}
      {modal?.name === 'folder' && <FolderDialog id={modal.id} agentId={modal.agentId} />}
      {modal?.name === 'removeFolder' && <RemoveFolderDialog id={modal.id} />}
      {modal?.name === 'claudeSettings' && <ClaudeSettingsPage id={modal.id} tab={modal.tab} />}
      {modal?.name === 'settings' && <SettingsPage />}
      {modal?.name === 'voice' && <VoicePage id={modal.id} />}
      {modal?.name === 'instructions' && <InstructionsPage id={modal.id} />}
      {modal?.name === 'delete' && <DeleteAgentDialog id={modal.id} />}
      <TextMenu />
      <Splash />
    </>
  );
}
