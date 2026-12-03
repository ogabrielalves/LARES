import type { Agent } from '@/types/agent';
import { activeTalk, statusKind, statusPhrase, type StatusKind } from '@/utils/agentState';
import { useNow } from './useNow';

/** O estado do agente agora (um dos 14) e o texto curto dele. O cronômetro anda a cada segundo só no terminal. */
export function useAgentStatus(agent: Agent): { kind: StatusKind; text: string } {
  // Com uma conversa recente com outro agente, confere de 5 em 5 s para ela voltar ao normal logo ao esfriar.
  const talking = agent.items.some((it) => it.kind === 'talk');
  const now = useNow(agent.status === 'runningTool' ? 1000 : talking && activeTalk(agent, Date.now()) ? 5000 : 15_000);
  const kind = statusKind(agent, now);
  return { kind, text: statusPhrase(agent, kind, now) };
}
