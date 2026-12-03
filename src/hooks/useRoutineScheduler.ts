// Dispara as rotinas dos agentes no horário marcado (só com o app aberto).
import { useEffect } from 'react';
import { replyToTelegram } from '@/hooks/useTelegramBridge';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentsStore } from '@/stores/agentsStore';
import { useRoutinesStore } from '@/stores/routinesStore';
import { isBusy } from '@/utils/labels';
import { dayKey, dueState, routineMessage } from '@/utils/routines';

const TICK_MS = 15_000;

export function useRoutineScheduler() {
  const { sendTo } = useAgentActions();
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const { agents } = useAgentsStore.getState();
      const { routines, patch, addRun } = useRoutinesStore.getState();
      for (const r of routines) {
        const agent = agents[r.agentId];
        if (!agent || !agent.alive) continue;
        const due = dueState(r, now);
        if (due === 'wait') continue;
        if (due === 'missed' && r.closed === 'skip') {
          patch(r.id, { lastDay: dayKey(now) });
          addRun(r.id, 'skip');
          continue;
        }
        if (isBusy(agent.status)) continue; // espera o agente terminar o que está fazendo
        patch(r.id, { lastDay: dayKey(now) });
        addRun(r.id, due === 'missed' ? 'late' : 'auto');
        replyToTelegram(r.agentId); // se o agente tem Telegram, a resposta da rotina também vai para lá
        void sendTo([r.agentId], routineMessage(r));
      }
    };
    tick();
    const t = setInterval(tick, TICK_MS);
    return () => clearInterval(t);
  }, [sendTo]);
}
