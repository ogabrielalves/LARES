import { useEffect, useMemo, useRef, useState } from 'react';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import { EngineIcon, engineName } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { LoopTag } from '@/components/atoms/LoopTag';
import { CopyButton } from '@/components/molecules/CopyButton';
import { Markdown } from '@/components/molecules/Markdown';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import { Bot } from '@/components/organisms/Bot';
import { ChatComposer } from '@/components/organisms/ChatComposer';
import { PermissionPrompt } from '@/components/organisms/PermissionPrompt';
import { useAgentActions } from '@/hooks/useAgentActions';
import { stopSpeech } from '@/services/speaker';
import { voiceKeyReady } from '@/services/voice';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent, ChatItem } from '@/types/agent';
import { clock, dayLabel, statusText, statusTone } from '@/utils/chat';
import { folderName, isBusy, summarizeTool, toolName } from '@/utils/labels';
import { contextColor, toPct } from '@/utils/usage';
import { liveDisplay } from '@/utils/voiceStyle';
import { AgentMenu } from './AgentMenu';
import styles from './AgentChat.module.css';

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

type Block =
  | { t: 'text'; key: string; text: string }
  | { t: 'steps'; key: string; tools: ToolItem[] }
  | { t: 'permission'; key: string }
  | { t: 'live'; key: string; text: string };

type Row =
  | { t: 'day'; key: string; label: string }
  | { t: 'new'; key: string }
  | { t: 'user'; key: string; text: string; at?: number; read: boolean }
  | { t: 'notice'; key: string; text: string }
  | { t: 'error'; key: string; text: string }
  | { t: 'agent'; key: string; at?: number; blocks: Block[] }
  | { t: 'typing'; key: string };

/** Agrupa os itens do chat como num mensageiro: respostas seguidas viram um bloco só. */
function buildRows(agent: Agent, newFrom: number | null): Row[] {
  const rows: Row[] = [];
  const items = agent.items;
  const hasNew = newFrom !== null && newFrom > 0 && items.slice(newFrom).some((it) => it.kind === 'assistant');
  let lastDay = '';
  let group: Extract<Row, { t: 'agent' }> | null = null;
  const busy = isBusy(agent.status);

  items.forEach((it, i) => {
    if (it.at) {
      const day = dayLabel(it.at);
      if (day !== lastDay) {
        rows.push({ t: 'day', key: `d-${it.id}`, label: day });
        lastDay = day;
        group = null;
      }
    }
    if (hasNew && i === newFrom) {
      rows.push({ t: 'new', key: 'new' });
      group = null;
    }
    switch (it.kind) {
      case 'user': {
        const answered = busy || items.slice(i + 1).some((x) => x.kind !== 'user');
        rows.push({ t: 'user', key: it.id, text: it.text, at: it.at, read: answered });
        group = null;
        break;
      }
      case 'notice':
        rows.push({ t: 'notice', key: it.id, text: it.text });
        group = null;
        break;
      case 'error':
        rows.push({ t: 'error', key: it.id, text: it.text });
        group = null;
        break;
      case 'assistant':
      case 'tool': {
        if (!group) {
          group = { t: 'agent', key: `g-${it.id}`, at: it.at, blocks: [] };
          rows.push(group);
        }
        const g: Extract<Row, { t: 'agent' }> = group;
        if (it.kind === 'assistant') g.blocks.push({ t: 'text', key: it.id, text: it.text });
        else {
          const prev = g.blocks[g.blocks.length - 1];
          if (prev?.t === 'steps') prev.tools.push(it);
          else g.blocks.push({ t: 'steps', key: it.id, tools: [it] });
        }
        break;
      }
    }
  });

  const live = liveDisplay(agent.streaming);
  const tail = (): Extract<Row, { t: 'agent' }> => {
    const last = rows[rows.length - 1];
    if (last?.t === 'agent') return last;
    const g: Extract<Row, { t: 'agent' }> = { t: 'agent', key: 'g-tail', at: Date.now(), blocks: [] };
    rows.push(g);
    return g;
  };
  if (agent.permission) tail().blocks.push({ t: 'permission', key: `p-${agent.permission.requestId}` });
  if (live) tail().blocks.push({ t: 'live', key: 'live', text: live });
  else if ((agent.status === 'thinking' || agent.status === 'runningTool') && !agent.permission) rows.push({ t: 'typing', key: 'typing' });
  return rows;
}

function ContextRing({ pct }: { pct: number }) {
  const circ = 2 * Math.PI * 9;
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="var(--border)" strokeWidth="3" />
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke={contextColor(pct)}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={`${((circ * pct) / 100).toFixed(2)} ${circ.toFixed(2)}`}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

function Steps({ tools }: { tools: ToolItem[] }) {
  return (
    <div className={styles.steps}>
      <div className={styles.stepsHead}>Atividade</div>
      <ul className={styles.stepList}>
        {tools.map((tl) => {
          const running = tl.result === undefined;
          const summary = summarizeTool(tl.name, tl.input);
          return (
            <li key={tl.id}>
              <details className={styles.step}>
                <summary className={styles.stepSum}>
                  {running ? (
                    <span className={styles.stepRun} aria-label="Rodando" />
                  ) : tl.isError ? (
                    <span className={styles.stepErr} aria-label="Erro"><Icon name="alert" size={15} /></span>
                  ) : (
                    <span className={styles.stepOk} aria-label="Concluído"><Icon name="check" size={15} strokeWidth={2.8} /></span>
                  )}
                  <span className={styles.stepKind}>{toolName(tl.name)}</span>
                  <span className={`${styles.stepText} selectable`}>{summary}</span>
                  {!running && <Icon name="chevron" size={13} style={{ marginLeft: 'auto', flex: 'none' }} />}
                </summary>
                {!running && (
                  <div className={styles.stepResult}>
                    <CodeBlock code={tl.result || '(sem saída)'} maxHeight={220} />
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type AgentChatProps = {
  id: string;
  /** Tela cheia (sem a lista ao lado): mostra os botões da janela e o voltar. */
  solo?: boolean;
  onBack?: () => void;
};

/** Conversa com um agente, no estilo mensageiro (tela de Agentes e conversa aberta). */
export function AgentChat({ id, solo = false, onBack }: AgentChatProps) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const openModal = useUiStore((s) => s.openModal);
  const markSeen = useUiStore((s) => s.markSeen);
  const speaking = useSpeechStore((s) => s.speakingId === id);
  const modal = useUiStore((s) => s.modal);
  const { sendTo, pause } = useAgentActions();
  const [hasVoiceKey, setHasVoiceKey] = useState<boolean | null>(null);
  const voiceOn = agent?.voice.enabled ?? false;

  // Confere a chave do Fish Audio ao ligar a voz e sempre que um modal fecha (pode ter sido Configurações).
  useEffect(() => {
    if (!voiceOn || modal) return;
    void voiceKeyReady().then(setHasVoiceKey).catch(() => setHasVoiceKey(false));
  }, [voiceOn, modal]);
  const endRef = useRef<HTMLDivElement>(null);

  // Onde começam as mensagens novas: foto do "visto" no momento em que a conversa abre
  // (quem usa remonta o chat com key={id} ao trocar de agente).
  const [newFrom] = useState<number | null>(() => useUiStore.getState().seen[id] ?? null);

  const count = agent?.items.length ?? 0;
  useEffect(() => {
    markSeen(id, count);
  }, [id, count, markSeen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [id, count, agent?.permission, agent?.status, agent?.streaming.length]);

  const rows = useMemo(() => (agent ? buildRows(agent, newFrom) : []), [agent, newFrom]);

  if (!agent) return null;
  const { config, status } = agent;
  const busy = isBusy(status);
  const tone = statusTone(status);
  const pct = toPct(agent.contextUsed / agent.contextWindow);
  const engine = config.engine ?? 'claude';

  const avatar = (size: number) => <Bot color={config.color} accessory={config.accessory} size={size} round label="" />;

  return (
    <main className={styles.main} data-hue={config.color}>
      <header className={styles.header} data-tauri-drag-region>
        {solo && (
          <div className={styles.soloLead}>
            <TrafficLights />
            {onBack && (
              <button type="button" className={styles.square} aria-label="Voltar para os agentes" title="Voltar para os agentes" onClick={onBack}>
                <Icon name="back" size={18} />
              </button>
            )}
          </div>
        )}
        <div className={styles.who}>
          <div className={styles.avatarWrap}>
            {avatar(42)}
            <span className={styles.engine} role="img" aria-label={`Programa: ${engineName(engine)}`} title={engineName(engine)}>
              <EngineIcon engine={engine} size={12} />
            </span>
          </div>
          <div className={styles.whoText}>
            <div className={styles.nameRow}>
              <h1 className={styles.name}>{config.name}</h1>
              {agent.personality && (
                <button
                  type="button"
                  className={styles.persona}
                  title={`Personalidade: ${agent.personality.name}`}
                  aria-label={`Tem personalidade: ${agent.personality.name}. Abrir configurações.`}
                  onClick={() => openModal({ name: 'claudeSettings', id })}
                >
                  <Icon name="sparkles" size={13} fill="currentColor" stroke="none" />
                </button>
              )}
              {agent.looping && <LoopTag />}
            </div>
            <div className={styles.statusLine} data-tone={tone}>
              <span className={`${styles.dot} ${busy ? styles.live : ''}`} aria-hidden="true" />
              <span className={styles.statusText}>{agent.alive ? statusText(agent) : 'Encerrado'}</span>
              <span aria-hidden="true">·</span>
              <span className={styles.project} title={config.projectPath}>{folderName(config.projectPath)}</span>
            </div>
          </div>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.pillBtn}
            aria-label={`Contexto usado: ${pct}%. Abrir detalhes`}
            title={`Contexto usado: ${pct}%`}
            onClick={() => openModal({ name: 'claudeSettings', id })}
          >
            <ContextRing pct={pct} />
            {pct}%
          </button>
          <button type="button" className={styles.pillBtn} disabled={!busy} onClick={() => void pause(id)}>
            <Icon name="pause" size={14} strokeWidth={3} />
            Pausar
          </button>
          <button type="button" className={styles.square} aria-label="Configurações do agente" title="Configurações do agente" onClick={() => openModal({ name: 'claudeSettings', id })}>
            <Icon name="sliders" size={18} />
          </button>
          <AgentMenu agent={agent} />
        </div>
      </header>

      <div className={styles.scroll}>
        <div className={styles.messages}>
          {rows.length === 0 && (
            <div className={styles.empty}>
              <span className={styles.emptyIcon} aria-hidden="true">
                <Icon name="chat" size={26} strokeWidth={1.8} />
              </span>
              <div className={styles.emptyTitle}>{agent.totalTokens > 0 ? 'Conversa limpa' : `Converse com ${config.name}`}</div>
              <p>
                {agent.totalTokens > 0
                  ? `${config.name} começa do zero. Configurações, voz e personalidade continuam iguais.`
                  : config.projectPath
                    ? `Trabalha na pasta ${folderName(config.projectPath)}.`
                    : 'Trabalha na sua pasta de usuário.'}
              </p>
            </div>
          )}
          {rows.map((r) => {
            switch (r.t) {
              case 'day':
                return <div key={r.key} className={styles.day}>{r.label}</div>;
              case 'new':
                return (
                  <div key={r.key} className={styles.newDiv} role="separator" aria-label="Mensagens novas">
                    <span />
                    NOVAS
                    <span />
                  </div>
                );
              case 'notice':
                return (
                  <div key={r.key} className={styles.notice} role="status">
                    <Icon name="compress" size={14} />
                    {r.text}
                  </div>
                );
              case 'error':
                return (
                  <div key={r.key} className={`${styles.error} selectable`} role="alert">
                    <Icon name="alert" size={16} />
                    <span>{r.text}</span>
                  </div>
                );
              case 'user':
                return (
                  <div key={r.key} className={styles.userWrap}>
                    <div className={styles.userLine}>
                      <CopyButton text={r.text} className={styles.copy} />
                      <div className={`${styles.user} selectable`}>{r.text}</div>
                    </div>
                    <div className={styles.meta}>
                      {r.at ? `${clock(r.at)} · ` : ''}
                      {r.read ? 'Lida' : 'Enviada'}
                      <span style={{ color: r.read ? 'var(--read-tick)' : 'var(--muted)', display: 'inline-flex' }}>
                        <Icon name="checks" size={15} strokeWidth={2.4} />
                      </span>
                    </div>
                  </div>
                );
              case 'typing':
                return (
                  <div key={r.key} className={styles.typingRow} role="status" aria-label={`${config.name} está trabalhando`}>
                    {avatar(36)}
                    <div className={styles.typing} aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                );
              case 'agent':
                return (
                  <div key={r.key} className={styles.agentRow}>
                    <div className={styles.agentAvatar}>{avatar(36)}</div>
                    <div className={styles.agentBody}>
                      <div className={styles.agentHead}>
                        <span className={styles.agentName}>{config.name}</span>
                        {r.at && <span className={styles.time}>{clock(r.at)}</span>}
                      </div>
                      {r.blocks.map((b, i) => {
                        const first = i === 0 ? styles.first : '';
                        switch (b.t) {
                          case 'text':
                            return (
                              <div key={b.key} className={styles.bubbleLine}>
                                <div className={`${styles.bubble} ${first}`}>
                                  <Markdown text={b.text} />
                                </div>
                                <CopyButton text={b.text} className={styles.copy} />
                              </div>
                            );
                          case 'live':
                            return (
                              <div key={b.key} className={`${styles.bubble} ${first}`}>
                                <div className={styles.liveText}>
                                  <Markdown text={b.text} />
                                  <span className={styles.caret} aria-hidden="true" />
                                </div>
                              </div>
                            );
                          case 'steps':
                            return <Steps key={b.key} tools={b.tools} />;
                          case 'permission':
                            return agent.permission ? (
                              <div key={b.key} className={styles.permission}>
                                <PermissionPrompt agentId={id} permission={agent.permission} />
                              </div>
                            ) : null;
                        }
                      })}
                    </div>
                  </div>
                );
            }
          })}
          <div ref={endRef} />
        </div>
      </div>

      <div className={styles.composer}>
        <ChatComposer
          id={`msg-${id}`}
          name={config.name}
          disabled={!agent.alive}
          onSend={(text) => sendTo([id], text)}
          voice={agent.voice.enabled}
          onToggleVoice={() => {
            const next = !agent.voice.enabled;
            setVoice(id, { enabled: next });
            if (!next) stopSpeech(id);
          }}
          speaking={speaking}
          onStopSpeaking={() => stopSpeech()}
          missingVoiceKey={hasVoiceKey === false}
          onOpenSettings={() => openModal({ name: 'settings' })}
        />
      </div>
    </main>
  );
}
