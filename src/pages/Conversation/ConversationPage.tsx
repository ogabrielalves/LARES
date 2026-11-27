import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { LoopTag } from '@/components/atoms/LoopTag';
import { Icon } from '@/components/atoms/Icon';
import { StatusDot } from '@/components/atoms/StatusDot';
import { Switch } from '@/components/atoms/Switch';
import { ThinkingDots } from '@/components/atoms/ThinkingDots';
import { CopyButton } from '@/components/molecules/CopyButton';
import { ContextMeter } from '@/components/molecules/ContextMeter';
import { Markdown } from '@/components/molecules/Markdown';
import { ProjectTag } from '@/components/molecules/ProjectTag';
import { StatusPill } from '@/components/molecules/StatusPill';
import { ThemeSwitch } from '@/components/molecules/ThemeSwitch';
import { Bot } from '@/components/organisms/Bot';
import { VoicePanel } from '@/components/organisms/VoicePanel';
import { Composer } from '@/components/organisms/Composer';
import { PermissionPrompt } from '@/components/organisms/PermissionPrompt';
import { WindowLayout } from '@/components/templates/WindowLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import { setScreenControl } from '@/services/agents';
import { deepseekBalance, deepseekModelName, formatBalance } from '@/services/deepseek';
import { liveDisplay } from '@/utils/voiceStyle';
import { effortName, folderName, isBusy, modeLabel, modelName } from '@/utils/labels';
import { ToolRow } from './parts/ToolRow';
import styles from './ConversationPage.module.css';

/** Saldo da conta da DeepSeek (atualiza quando a conversa abre e a cada resposta). */
function DeepseekBalanceFact({ refreshKey, model }: { refreshKey: number; model: string }) {
  const [text, setText] = useState<string | null>(null);
  const [low, setLow] = useState(false);
  useEffect(() => {
    let alive = true;
    void deepseekBalance(model)
      .then((b) => {
        if (!alive) return;
        setText(formatBalance(b));
        setLow(!b.available);
      })
      .catch(() => alive && setText('indisponível'));
    return () => {
      alive = false;
    };
  }, [refreshKey, model]);
  return (
    <>
      <dt>Saldo</dt>
      <dd style={low ? { color: 'var(--danger)', fontWeight: 600 } : undefined} title="Saldo da sua conta na DeepSeek">
        {text ?? '…'}
        {low && ' · sem saldo'}
      </dd>
    </>
  );
}

export function ConversationPage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setConfig = useAgentsStore((s) => s.setConfig);
  const { openBoard, openModal } = useUiStore();
  const { sendTo, pause, compact, clear } = useAgentActions();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [agent?.items.length, agent?.permission, agent?.status, agent?.streaming.length]);

  if (!agent) return null;
  const { config, status } = agent;
  const busy = isBusy(status);
  const live = liveDisplay(agent.streaming);

  const left = (
    <>
      <Button size="sm" onClick={openBoard} icon={<Icon name="back" size={16} />} style={{ paddingLeft: 8 }}>
        Quadro
      </Button>
      <h1 className={styles.title}>{config.name}</h1>
      <ProjectTag name={folderName(config.projectPath)} title={config.projectPath} />
    </>
  );

  return (
    <WindowLayout headerLeft={left} headerRight={<ThemeSwitch />} scroll={false}>
      <div className={styles.split} data-hue={config.color}>
        <aside className={styles.aside}>
          <div className={styles.botBox}>
            <Bot color={config.color} accessory={config.accessory} size={190} label={config.name} />
          </div>
          <div className={styles.who}>
            <span className={styles.whoName}>{config.name}</span>
            {agent.personality && (
              <button
                type="button"
                className={styles.persBadge}
                title={`Personalidade: ${agent.personality.name}`}
                aria-label={`Tem personalidade: ${agent.personality.name}. Abrir configurações.`}
                onClick={() => openModal({ name: 'claudeSettings', id })}
              >
                <Icon name="sparkles" size={14} fill="currentColor" stroke="none" />
              </button>
            )}
          </div>
          <StatusPill status={status} tool={agent.tool} />
          {agent.looping && <LoopTag />}
          <dl className={styles.facts}>
            <dt>Projeto</dt>
            <dd className={styles.mono}>{folderName(config.projectPath)}</dd>
            <dt>Modo</dt>
            <dd>{modeLabel(config.permissionMode)}</dd>
            <dt>Modelo</dt>
            <dd>{config.engine === 'deepseek' ? `DeepSeek · ${deepseekModelName(config.model)} · esforço ${effortName(config.effort)}` : `${modelName(config.model)} · esforço ${effortName(config.effort)}`}</dd>
            <dt>Tokens</dt>
            <dd>{agent.totalTokens.toLocaleString('pt-BR')}</dd>
            {config.engine === 'deepseek' && <DeepseekBalanceFact refreshKey={agent.totalTokens} model={config.model} />}
          </dl>
          <ContextMeter
            used={agent.contextUsed}
            window={agent.contextWindow}
            onCompact={() => void compact(id)}
            compacting={agent.compacting}
            canCompact={agent.alive && !busy && agent.contextUsed > 0}
            onClear={() => void clear(id)}
            canClear={agent.alive && !busy && !agent.compacting && (agent.items.length > 0 || agent.contextUsed > 0)}
          />
          <div className={styles.screenRow}>
            <div className={styles.screenText}>
              <span className={styles.screenTitle}>Liberar controle da máquina</span>
              <span className={styles.screenHint}>
                {config.screenControl ? 'Pode usar mouse, teclado e ver a tela.' : 'Não mexe na tela; usa outros meios.'}
              </span>
            </div>
            <Switch
              label="Liberar controle da máquina"
              checked={config.screenControl}
              disabled={!agent.alive}
              onChange={(v) => {
                setConfig(id, { screenControl: v });
                void setScreenControl(id, v).catch(() => setConfig(id, { screenControl: !v }));
              }}
            />
          </div>
          <VoicePanel agentId={id} />
          <button type="button" className={styles.cfgBtn} onClick={() => openModal({ name: 'claudeSettings', id })}>
            <Icon name="sliders" size={17} />
            Configurações do agente
          </button>
          <div className={styles.asideActions}>
            <Button style={{ flex: 1 }} disabled={!busy} onClick={() => void pause(id)} icon={<Icon name="pause" size={15} />}>
              Pausar
            </Button>
            <Button style={{ flex: 1, color: 'var(--danger)' }} onClick={() => openModal({ name: 'delete', id })} icon={<Icon name="trash" size={16} />}>
              Apagar
            </Button>
          </div>
        </aside>

        <section className={styles.chat}>
          <div className={styles.scroll}>
            <div className={styles.messages}>
              {agent.items.length === 0 && (
                <p className={styles.hint}>Converse com {config.name}. {config.projectPath ? `Ele trabalha na pasta ${folderName(config.projectPath)}.` : 'Ele trabalha na sua pasta de usuário.'}</p>
              )}
              {agent.items.map((it) => {
                switch (it.kind) {
                  case 'user':
                    return (
                      <div key={it.id} className={styles.userWrap}>
                        <CopyButton text={it.text} className={styles.copy} />
                        <div className={`${styles.user} selectable`}>{it.text}</div>
                      </div>
                    );
                  case 'assistant':
                    return (
                      <div key={it.id} className={styles.assistant}>
                        <StatusDot size={30} color="var(--a-dot)" />
                        <Markdown text={it.text} />
                        <CopyButton text={it.text} className={styles.copy} />
                      </div>
                    );
                  case 'tool':
                    return <ToolRow key={it.id} item={it} />;
                  case 'notice':
                    return (
                      <div key={it.id} className={styles.notice} role="status">
                        <Icon name="compress" size={14} />
                        <span>{it.text}</span>
                      </div>
                    );
                  case 'error':
                    return (
                      <div key={it.id} className={`${styles.error} selectable`} role="alert">
                        <Icon name="alert" size={16} />
                        <span>{it.text}</span>
                      </div>
                    );
                }
              })}
              {agent.permission && (
                <div className={styles.permission}>
                  <PermissionPrompt agentId={id} permission={agent.permission} />
                </div>
              )}
              {live && (
                <div className={styles.assistant}>
                  <StatusDot size={30} color="var(--a-dot)" />
                  <div className={styles.liveText}>
                    <Markdown text={live} />
                    <span className={styles.caret} aria-hidden="true" />
                  </div>
                </div>
              )}
              {(status === 'thinking' || status === 'runningTool') && !live && <ThinkingDots />}
              <div ref={endRef} />
            </div>
          </div>
          <div className={styles.composer}>
            <Composer
              id="chat-msg"
              label={`Mensagem para ${config.name}`}
              placeholder={`Responder ao ${config.name}…`}
              disabled={!agent.alive}
              onSend={(text) => sendTo([id], text)}
              accent="var(--a-dot)"
            />
          </div>
        </section>
      </div>
    </WindowLayout>
  );
}
