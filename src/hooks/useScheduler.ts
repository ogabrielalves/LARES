// Dispara os agendamentos criados pelos agentes quando chega a hora (só com o app aberto).
import { useEffect } from 'react';
import { useAgentActions } from '@/hooks/useAgentActions';
import { replyToTelegram } from '@/hooks/useTelegramBridge';
import { useAgentsStore } from '@/stores/agentsStore';
import { scheduleMessage, useScheduleStore } from '@/stores/scheduleStore';
import { isBusy } from '@/utils/labels';

const TICK_MS = 5_000;

export function useScheduler() {
  const { sendTo } = useAgentActions();
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const { agents } = useAgentsStore.getState();
      const { items, patch, addRun } = useScheduleStore.getState();
      for (const s of items) {
        if (s.paused || s.done || s.due > now) continue;
        const agent = agents[s.agentId];
        if (!agent || !agent.alive || isBusy(agent.status)) continue; // espera o agente ficar livre
        if (s.kind === 'every') {
          const step = s.min * 60_000;
          patch(s.id, { due: s.due + Math.ceil((now - s.due + 1) / step) * step }); // sem acumular execuções perdidas
        } else {
          patch(s.id, { done: true });
        }
        addRun(s.id, 'Executado no horário.');
        replyToTelegram(s.agentId);
        useAgentsStore.getState().recordSchedule(s.agentId, 'alert', { scheduleId: s.id, name: s.name, act: s.act, quote: s.quote, kind: s.kind, min: s.min, due: s.due, made: s.made });
        void sendTo([s.agentId], scheduleMessage(s), [], true);
      }
    };
    tick();
    const t = setInterval(tick, TICK_MS);
    return () => clearInterval(t);
  }, [sendTo]);
}
