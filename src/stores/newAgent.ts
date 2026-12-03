import type { Agent, AgentConfig } from '@/types/agent';
import { initialVoiceId } from './settingsStore';

/** Agente recém-criado, sem conversa. */
export const newAgent = (id: string, config: AgentConfig): Agent => ({
  id,
  createdAt: Date.now(),
  config,
  status: 'idle',
  statusAt: Date.now(),
  tool: null,
  items: [],
  permission: null,
  task: '',
  lastText: '',
  instructions: null,
  contextUsed: 0,
  contextWindow: 200_000,
  totalTokens: 0,
  costUsd: 0,
  voice: { enabled: false, voiceId: initialVoiceId() },
  streaming: '',
  compacting: false,
  contextReport: null,
  contextLoading: false,
  looping: false,
  alive: true,
  sessionId: null,
  handoff: null,
  vault: { state: 'ok', detail: null },
  tasks: [],
});
