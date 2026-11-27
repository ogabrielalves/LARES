import { Button } from '@/components/atoms/Button';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import { Icon } from '@/components/atoms/Icon';
import { LoopTag } from '@/components/atoms/LoopTag';
import { IconButton } from '@/components/atoms/IconButton';
import { StatusDot } from '@/components/atoms/StatusDot';
import { ThinkingDots } from '@/components/atoms/ThinkingDots';
import { ProjectTag } from '@/components/molecules/ProjectTag';
import { StatusPill } from '@/components/molecules/StatusPill';
import { Bot } from '@/components/organisms/Bot';
import { PermissionPrompt } from '@/components/organisms/PermissionPrompt';
import { useSpeechStore } from '@/stores/speechStore';
import type { Agent } from '@/types/agent';
import { liveDisplay } from '@/utils/voiceStyle';
import { folderName, isShellTool, modelName, plainText, summarizeTool, toolName } from '@/utils/labels';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import styles from './AgentCard.module.css';

type AgentCardProps = {
  agent: Agent;
  index: number;
  onOpen: () => void;
  onDelete: () => void;
  onPersonality: () => void;
};

function moodOf(s: Agent['status']) {
  return s === 'thinking' ? 'thinking' : s === 'runningTool' ? 'working' : s === 'waitingUser' ? 'waiting' : 'idle';
}

function lastTool(agent: Agent) {
  for (let i = agent.items.length - 1; i >= 0; i--) {
    const it = agent.items[i];
    if (it.kind === 'tool') return it;
  }
  return null;
}

function lastError(agent: Agent) {
  for (let i = agent.items.length - 1; i >= 0; i--) {
    const it = agent.items[i];
    if (it.kind === 'error') return it.text;
  }
  return 'Algo deu errado.';
}

export function AgentCard({ agent, index, onOpen, onDelete, onPersonality }: AgentCardProps) {
  const { config, status } = agent;
  const speaking = useSpeechStore((s) => s.speakingId === agent.id);
  const tool = lastTool(agent);
  const live = liveDisplay(agent.streaming);
  const shellCmd = status === 'runningTool' && tool && isShellTool(tool.name) ? summarizeTool(tool.name, tool.input) : '';

  let label = 'Pronto';
  let text = 'Envie uma mensagem para começar.';
  switch (status) {
    case 'thinking':
      label = live ? 'Respondendo' : 'Tarefa atual';
      text = live ? plainText(live).slice(-280) : agent.task || 'Pensando…';
      break;
    case 'runningTool':
      label = 'Executando';
      text = shellCmd ? 'Rodando um comando no terminal.' : tool ? `${toolName(tool.name)}: ${summarizeTool(tool.name, tool.input)}` : 'Trabalhando…';
      break;
    case 'waitingUser':
      label = agent.permission?.toolName === 'AskUserQuestion' ? 'Pergunta para você' : 'Aguardando você';
      text = agent.permission?.toolName === 'ExitPlanMode' ? '' : agent.permission?.toolName === 'AskUserQuestion' ? '' : agent.permission?.description ?? '';
      break;
    case 'done':
      label = 'Última entrega';
      text = plainText(agent.lastText) || 'Tarefa concluída.';
      break;
    case 'paused':
      label = 'Pausado';
      text = 'Você interrompeu o que ele estava fazendo.';
      break;
    case 'error':
      label = 'Erro';
      text = lastError(agent);
      break;
  }

  return (
    <section className={styles.card} data-hue={config.color} aria-label={config.name} style={{ animationDelay: `${index * 0.07}s` }}>
      <div className={styles.head}>
        <StatusDot pulse={status === 'thinking' || status === 'runningTool'} />
        <h2 className={styles.name}>{config.name}</h2>
        {agent.personality && (
          <button
            type="button"
            className={styles.persona}
            title={`Personalidade: ${agent.personality.name}`}
            aria-label={`Tem personalidade: ${agent.personality.name}. Abrir.`}
            onClick={onPersonality}
          >
            <Icon name="sparkles" size={14} fill="currentColor" stroke="none" />
          </button>
        )}
        <span className={styles.engine} title={`Roda com ${config.engine === 'deepseek' ? 'DeepSeek' : 'Claude'} · ${modelName(config.model)}`}>
          <EngineIcon engine={config.engine ?? 'claude'} size={13} />
          {config.engine === 'deepseek' ? 'DeepSeek' : 'Claude'}
        </span>
        <ProjectTag name={folderName(config.projectPath)} title={config.projectPath} />
        {agent.looping && <LoopTag />}
        <span className={styles.pill}>
          <StatusPill status={status} tool={agent.tool} />
        </span>
        <IconButton label={`Apagar ${config.name}`} tone="danger" size={36} onClick={onDelete}>
          <Icon name="trash" size={17} />
        </IconButton>
      </div>
      <div className={styles.stage}>
        <Bot color={config.color} accessory={config.accessory} size={150} bob delay={index * 0.4} mood={speaking ? 'speaking' : moodOf(status)} label={`${config.name}, boneco ${config.color}`} />
        <div className={styles.info}>
          <div className={styles.label}>{label}</div>
          {text && <p className={`${styles.text} selectable`}>{text}</p>}
          {status === 'thinking' && !live && <ThinkingDots />}
          {shellCmd && <CodeBlock code={shellCmd} maxHeight={90} />}
          {status === 'waitingUser' && agent.permission && <PermissionPrompt agentId={agent.id} permission={agent.permission} compact />}
          <Button variant="ghost" size="sm" onClick={onOpen} className={styles.open}>
            Abrir conversa
          </Button>
        </div>
      </div>
    </section>
  );
}
