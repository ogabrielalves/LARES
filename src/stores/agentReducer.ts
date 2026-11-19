import type { Agent, AgentEvent, ChatItem } from '@/types/agent';
import { formatTokens } from '@/utils/usage';
import { splitSpeech, withoutTags } from '@/utils/voiceStyle';

let seq = 0;
export const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${seq++}`;

/** Aplica um evento do backend ao estado de um agente (função pura). */
export function reduceAgent(agent: Agent, event: AgentEvent): Agent {
  switch (event.type) {
    case 'started':
      return { ...agent, sessionId: event.sessionId };

    case 'status': {
      const settled = event.status !== 'waitingUser' && event.status !== 'runningTool' && event.status !== 'thinking';
      return {
        ...agent,
        status: event.status,
        tool: event.status === 'runningTool' ? event.tool : null,
        permission: settled ? null : agent.permission,
        streaming: settled ? '' : agent.streaming,
      };
    }

    case 'assistant': {
      const items = [...agent.items];
      let lastText = agent.lastText;
      for (const b of event.blocks) {
        if (b.kind === 'text') {
          const shown = withoutTags(splitSpeech(b.text).display);
          if (!shown) continue;
          items.push({ kind: 'assistant', id: nextId('a'), text: shown });
          lastText = shown;
        } else {
          items.push({ kind: 'tool', id: nextId('t'), toolUseId: b.id, name: b.name, input: b.input });
        }
      }
      return { ...agent, items, lastText, streaming: '' };
    }

    case 'toolResult':
      return {
        ...agent,
        items: agent.items.map((it): ChatItem =>
          it.kind === 'tool' && it.toolUseId === event.toolUseId
            ? { ...it, result: event.content, isError: event.isError }
            : it,
        ),
      };

    case 'permission':
      return {
        ...agent,
        permission: {
          requestId: event.requestId,
          toolName: event.toolName,
          input: event.input,
          description: event.description,
        },
      };

    case 'compacted':
      return {
        ...agent,
        compacting: false,
        contextUsed: event.postTokens,
        items: [
          ...agent.items,
          { kind: 'notice', id: nextId('n'), text: `Conversa compactada: de ${formatTokens(event.preTokens)} para ${formatTokens(event.postTokens)} tokens.` },
        ],
      };

    case 'cleared':
      return { ...agent, items: [], streaming: '', lastText: '', contextUsed: 0, tool: null, permission: null };

    case 'turnDone':
      return { ...agent, compacting: false, streaming: '', lastText: withoutTags(splitSpeech(event.text).display) || agent.lastText };

    case 'error':
      return {
        ...agent,
        compacting: false,
        streaming: '',
        items: [...agent.items, { kind: 'error', id: nextId('e'), text: event.message }],
      };

    case 'textDelta':
      return { ...agent, streaming: agent.streaming + event.text };

    case 'context':
      return { ...agent, contextUsed: event.used };

    case 'turnUsage':
      return {
        ...agent,
        totalTokens: agent.totalTokens + event.tokens,
        contextWindow: event.contextWindow ?? agent.contextWindow,
        costUsd: event.costUsd ?? agent.costUsd,
      };

    case 'rateLimits':
      return agent;

    case 'exited':
      return { ...agent, compacting: false, streaming: '', alive: false, tool: null, permission: null };
  }
}
