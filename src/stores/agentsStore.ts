import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Agent, AgentConfig, AgentEnvelope, Decision, Personality } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { nextId, reduceAgent } from './agentReducer';
import { initialVoiceId } from './settingsStore';

type AgentsState = {
  agents: Record<string, Agent>;
  order: string[];
  addAgent: (id: string, config: AgentConfig) => void;
  removeAgent: (id: string) => void;
  applyEvent: (e: AgentEnvelope) => void;
  pushUser: (ids: string[], text: string, files?: string[]) => void;
  clearPermission: (id: string) => void;
  /** Guarda no chat como você respondeu a um pedido do agente. */
  addDecision: (id: string, d: Decision) => void;
  setPersonality: (id: string, p: Personality | null) => void;
  setVoice: (id: string, patch: Partial<Agent['voice']>) => void;
  setConfig: (id: string, patch: Partial<Pick<AgentConfig, 'model' | 'effort' | 'screenControl'>>) => void;
  setCompacting: (id: string, compacting: boolean) => void;
  setContextLoading: (id: string, loading: boolean) => void;
};

export const useAgentsStore = create<AgentsState>((set) => ({
  agents: {},
  order: [],
  addAgent: (id, config) =>
    set((s) => ({
      agents: {
        ...s.agents,
        [id]: {
          id,
          config,
          status: 'idle',
          tool: null,
          items: [],
          permission: null,
          task: '',
          lastText: '',
          personality: null,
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
        },
      },
      order: [...s.order, id],
    })),

  removeAgent: (id) =>
    set((s) => {
      const { [id]: _removed, ...rest } = s.agents;
      return { agents: rest, order: s.order.filter((x) => x !== id) };
    }),

  applyEvent: ({ agentId, event }) =>
    set((s) => {
      const agent = s.agents[agentId];
      if (!agent) return s;
      return { agents: { ...s.agents, [agentId]: reduceAgent(agent, event) } };
    }),

  pushUser: (ids, text, files = []) =>
    set((s) => {
      const agents = { ...s.agents };
      for (const id of ids) {
        const a = agents[id];
        if (!a) continue;
        agents[id] = {
          ...a,
          task: text || files.map(fileBaseName).join(', '),
          items: [...a.items, { kind: 'user', id: nextId('u'), text, files, at: Date.now() }],
        };
      }
      return { agents };
    }),

  clearPermission: (id) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, permission: null } } };
    }),

  addDecision: (id, d) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, items: [...a.items, { kind: 'decision', id: nextId('d'), at: Date.now(), ...d }] } } };
    }),

  setPersonality: (id, personality) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, personality } } };
    }),

  setVoice: (id, patch) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, voice: { ...a.voice, ...patch } } } };
    }),

  setConfig: (id, patch) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, config: { ...a.config, ...patch } } } };
    }),

  setCompacting: (id, compacting) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, compacting } } };
    }),

  setContextLoading: (id, contextLoading) =>
    set((s) => {
      const a = s.agents[id];
      if (!a) return s;
      return { agents: { ...s.agents, [id]: { ...a, contextLoading } } };
    }),
}));

const selectAgentList = (s: AgentsState): Agent[] =>
  s.order.map((id) => s.agents[id]).filter(Boolean);

/** Lista de agentes na ordem de criação (useShallow evita re-render infinito). */
export const useAgentList = () => useAgentsStore(useShallow(selectAgentList));
