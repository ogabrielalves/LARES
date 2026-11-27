import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import { AgentChat } from '@/components/organisms/AgentChat';
import { Bot } from '@/components/organisms/Bot';
import { ScreenControlBanner } from '@/components/organisms/ScreenControlBanner';
import { useAgentList, useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { lastAt, listTime, previewOf, statusTone, unreadCount } from '@/utils/chat';
import { folderName } from '@/utils/labels';
import styles from './AgentsPage.module.css';

type Tab = 'todos' | 'nao';
type Row = { agent: Agent; at: number | null; unread: number; needs: boolean; preview: string };

function RailLink({ icon, label, active = false, onClick, className }: { icon: IconName; label: string; active?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={`${styles.railBtn} ${active ? styles.railOn : ''} ${className ?? ''}`}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}

/** Tela de Agentes: lista de conversas à esquerda e o chat do agente escolhido. */
export function AgentsPage() {
  const agents = useAgentList();
  const maxAgents = useAgentsStore((s) => s.maxAgents);
  const { selected, select, seen, openModal, openUsage, openBoard, openConversation } = useUiStore();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('todos');
  const atLimit = agents.length >= maxAgents;

  // Sempre tem um agente aberto quando existe algum.
  const current = agents.find((a) => a.id === selected) ?? null;
  useEffect(() => {
    if (!current && agents.length > 0) select(agents[0].id);
  }, [current, agents, select]);

  const rows: Row[] = useMemo(
    () =>
      agents
        .map((agent) => ({
          agent,
          at: lastAt(agent),
          unread: agent.id === selected ? 0 : unreadCount(agent, seen[agent.id]),
          needs: agent.status === 'waitingUser' && !!agent.permission,
          preview: previewOf(agent),
        }))
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
    [agents, seen, selected],
  );

  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) => !q || r.agent.config.name.toLowerCase().includes(q) || r.preview.toLowerCase().includes(q) || folderName(r.agent.config.projectPath).toLowerCase().includes(q),
  );
  const unreadTotal = rows.filter((r) => r.unread > 0).length;

  const needs = visible.filter((r) => r.needs);
  const unread = visible.filter((r) => !r.needs && r.unread > 0);
  const rest = visible.filter((r) => !r.needs && r.unread === 0);
  const sections =
    tab === 'nao'
      ? [{ key: 'unread', title: 'Não lidas', rows: visible.filter((r) => r.unread > 0), tone: styles.cntPrim }]
      : [
          { key: 'needs', title: 'Precisa de você', rows: needs, tone: styles.cntAsk },
          { key: 'unread', title: 'Não lidas', rows: unread, tone: styles.cntPrim },
          { key: 'rest', title: 'Recentes', rows: rest, tone: styles.cntSoft },
        ];
  const shown = sections.filter((s) => s.rows.length > 0);

  const newAgent = () => openModal({ name: 'new' });

  return (
    <div className={styles.window}>
      <nav className={styles.rail} aria-label="Navegação" data-tauri-drag-region>
        <div className={styles.lights}>
          <TrafficLights />
        </div>
        <RailLink icon="chat" label="Agentes" active onClick={() => undefined} />
        <RailLink icon="chart" label="Uso" onClick={openUsage} />
        <RailLink icon="grid" label="Quadro de agentes" onClick={openBoard} />
        <RailLink icon="gear" label="Configurações" onClick={() => openModal({ name: 'settings' })} className={styles.railBottom} />
      </nav>

      <aside className={styles.side} aria-label="Conversas com agentes">
        <div className={styles.searchRow} data-tauri-drag-region>
          <label htmlFor="busca-agente" className={styles.srOnly}>
            Buscar agente
          </label>
          <div className={styles.search}>
            <Icon name="search" size={17} />
            <input id="busca-agente" type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" />
          </div>
          <button
            type="button"
            className={styles.newBtn}
            aria-label="Novo agente"
            title={atLimit ? `Limite de ${maxAgents} agentes atingido` : 'Novo agente'}
            disabled={atLimit}
            onClick={newAgent}
          >
            <Icon name="plus" size={20} strokeWidth={2.2} />
          </button>
        </div>

        <div role="tablist" aria-label="Filtro" className={styles.tabs}>
          {(
            [
              ['todos', 'Todos', 0],
              ['nao', 'Não lidas', unreadTotal],
            ] as const
          ).map(([key, label, n]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`${styles.tab} ${tab === key ? styles.tabOn : ''}`} onClick={() => setTab(key)}>
              {label}
              {n > 0 && <span className={styles.tabCount}>{n}</span>}
            </button>
          ))}
        </div>

        <div className={styles.list}>
          {shown.map((s) => (
            <section key={s.key} className={styles.section}>
              <h2 className={styles.sectionTitle}>
                {s.title}
                <span className={`${styles.cnt} ${s.tone}`}>{s.rows.length}</span>
              </h2>
              {s.rows.map(({ agent: a, at, unread: n, needs: ask, preview }) => {
                const on = a.id === selected;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`${styles.row} ${on ? styles.rowOn : ''}`}
                    aria-current={on ? 'true' : undefined}
                    onClick={() => select(a.id)}
                    onDoubleClick={() => openConversation(a.id)}
                    title="Clique duas vezes para abrir em tela cheia"
                  >
                    <div className={styles.rowAvatar} data-tone={statusTone(a.status)}>
                      <Bot color={a.config.color} accessory={a.config.accessory} size={48} round label="" />
                      <span className={styles.rowDot} aria-hidden="true" />
                    </div>
                    <div className={styles.rowBody}>
                      <div className={styles.rowTop}>
                        <span className={styles.rowName}>{a.config.name}</span>
                        <span className={styles.rowChip} title={a.config.projectPath}>{folderName(a.config.projectPath)}</span>
                        <span className={styles.rowTime}>{listTime(at)}</span>
                      </div>
                      <div className={styles.rowBottom}>
                        <span className={styles.rowPreview}>{preview}</span>
                        {n > 0 && (
                          <span className={styles.unread} aria-label={`${n} ${n === 1 ? 'mensagem nova' : 'mensagens novas'}`}>
                            {n}
                          </span>
                        )}
                        {ask && (
                          <span className={styles.bell} role="img" aria-label="Precisa de você">
                            <Icon name="bell" size={13} strokeWidth={2.4} />
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </section>
          ))}
          {agents.length > 0 && shown.length === 0 && <div className={styles.none}>{q ? 'Nenhum agente encontrado.' : 'Nenhuma conversa não lida.'}</div>}
          {agents.length === 0 && <div className={styles.none}>Nenhum agente ainda.</div>}
        </div>
      </aside>

      <div className={styles.chatArea}>
        <ScreenControlBanner />
        {current ? (
          <AgentChat key={current.id} id={current.id} />
        ) : (
          <div className={styles.empty} data-tauri-drag-region>
            <Bot color="laranja" accessory="7" size={170} bob label="Nenhum agente ainda" />
            <h2 className={styles.emptyTitle}>Nenhum agente por aqui</h2>
            <p className={styles.emptyText}>Crie um agente (Claude ou DeepSeek), escolha a pasta do projeto e comece a conversar.</p>
            <Button variant="primary" size="lg" onClick={newAgent} icon={<Icon name="plus" size={16} strokeWidth={2.2} />}>
              Novo agente
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
