import type { Agent } from '@/types/agent';
import { statusKind, statusPhrase, type StatusKind } from '@/utils/agentState';
import { useNow } from './useNow';

/** O estado do agente agora (um dos 13) e o texto curto dele. O cronômetro anda a cada segundo só no terminal. */
export function useAgentStatus(agent: Agent): { kind: StatusKind; text: string } {
  const now = useNow(agent.status === 'runningTool' ? 1000 : 15_000);
  const kind = statusKind(agent, now);
  return { kind, text: statusPhrase(agent, kind, now) };
}
