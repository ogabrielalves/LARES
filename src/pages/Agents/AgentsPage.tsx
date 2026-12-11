import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { AppRail } from '@/components/organisms/AppRail';
import { AgentChat, AgentContextMenu } from '@/components/organisms/AgentChat';
import { StatusDot } from '@/components/atoms/StatusDot';
import { Bot } from '@/components/organisms/Bot';
import { ScreenControlBanner } from '@/components/organisms/ScreenControlBanner';
import { useAgentStatus } from '@/hooks/useAgentStatus';
import { useAgentList } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { isActivity } from '@/utils/agentState';
import { lastAt, listTime, previewOf, unreadCount } from '@/utils/chat';
import { folderName } from '@/utils/labels';
import styles from './AgentsPage.module.css';

type Tab = 'todos' | 'nao';

const SIDE_MIN = 260;
const SIDE_MAX = 560;
const SIDE_DEFAULT = 340;
const SIDE_KEY = 'lares.sideWidth';
const SIDE_COLLAPSED_KEY = 'lares.sideCollapsed';

function loadWidth() {
  const n = Number(localStorage.getItem(SIDE_KEY));
  return Number.isFinite(n) && n >= SIDE_MIN && n <= SIDE_MAX ? n : SIDE_DEFAULT;
}

type Row = { agent: Agent; at: number | null; unread: number; needs: boolean; working: boolean; preview: string };

/** Avatar do agente com o selo do estado (um dos 13). Quem pede você ganha um anel de destaque. */
function RowAvatar({ agent, size }: { agent: Agent; size: number }) {
  const { kind } = useAgentStatus(agent);
  return (
    <div className={`${styles.rowAvatar} ${kind === 'espera' ? styles.rowAsk : ''}`}>
      <Bot color={agent.config.color} accessory={agent.config.accessory} size={size} round label="" />
      <span className={styles.rowBadge}>
        <StatusDot kind={kind} size={12} />
      </span>
    </div>
  );
}

/** Linha de baixo da conversa: o estado em texto quando há atividade ou o agente não está disponível; senão a prévia. */
function RowLine({ agent, preview }: { agent: Agent; preview: string }) {
  const { kind, text } = useAgentStatus(agent);
  // Atividade, erro, pausa e ausência dizem o estado; no resto (online, concluído, esperando) vale a prévia da conversa.
  const says = isActivity(kind) || kind === 'erro' || kind === 'pausado' || kind === 'inativo' || kind === 'offline';
  const shown = says ? text : preview;
  return <span className={`${styles.rowPreview} ${kind === 'espera' ? styles.rowPreviewAsk : ''}`}>{shown}</span>;
}

/**
 * Uma conversa da lista. Memoizada: enquanto um agente escreve, só a linha dele se refaz
 * (as outras recebem o mesmo agente e a mesma prévia).
 */
const ConvRow = memo(function ConvRow({
  row: { agent: a, at, unread: n, needs: ask, preview },
  on,
  onSelect,
  onOpen,
  onMenu,
}: {
  row: Row;
  on: boolean;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onMenu: (m: { id: string; x: number; y: number }) => void;
}) {
  return (
    <button
      type="button"
      className={`${styles.row} ${on ? styles.rowOn : ''} ${ask ? styles.rowNeeds : ''}`}
      aria-current={on ? 'true' : undefined}
      onClick={() => onSelect(a.id)}
      onDoubleClick={() => onOpen(a.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ id: a.id, x: e.clientX, y: e.clientY });
      }}
      title="Clique duas vezes para abrir em tela cheia"
    >
      <RowAvatar agent={a} size={48} />
      <div className={styles.rowBody}>
        <div className={styles.rowTop}>
          <span className={styles.rowName}>{a.config.name}</span>
          {a.config.title && <span className={styles.rowTitle} title={a.config.title}>{a.config.title}</span>}
          <span className={styles.rowChip} title={a.config.projectPath}>{folderName(a.config.projectPath)}</span>
          <span className={styles.rowTime}>{listTime(at)}</span>
        </div>
        <div className={styles.rowBottom}>
          <RowLine agent={a} preview={preview} />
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
}, (p, q) => p.on === q.on && p.row.agent === q.row.agent && p.row.at === q.row.at && p.row.unread === q.row.unread && p.row.needs === q.row.needs && p.row.preview === q.row.preview);

/** Tela de Agentes: lista de conversas à esquerda e o chat do agente escolhido. */
export function AgentsPage() {
  const agents = useAgentList();
  const { selected, select, seen, openModal, openConversation } = useUiStore();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('todos');
  const [width, setWidth] = useState(loadWidth);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDE_COLLAPSED_KEY) === '1');
  const [resizing, setResizing] = useState(false);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      localStorage.setItem(SIDE_COLLAPSED_KEY, c ? '0' : '1');
      return !c;
    });
  };

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = width;
      let last = startW;
      setResizing(true);
      const move = (ev: PointerEvent) => {
        last = Math.min(SIDE_MAX, Math.max(SIDE_MIN, startW + ev.clientX - startX));
        setWidth(last);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        setResizing(false);
        localStorage.setItem(SIDE_KEY, String(last));
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    },
    [width],
  );

  const onResizeKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = Math.min(SIDE_MAX, Math.max(SIDE_MIN, width + (e.key === 'ArrowRight' ? 20 : -20)));
    setWidth(next);
    localStorage.setItem(SIDE_KEY, String(next));
  };
  /** Menu do botão direito aberto numa conversa. */
  const [ctx, setCtx] = useState<{ id: string; x: number; y: number } | null>(null);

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
          // Pensando, rodando uma ferramenta ou escrevendo a resposta.
          working: agent.status === 'thinking' || agent.status === 'runningTool' || !!agent.streaming,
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
    <div className={`${styles.window} ${resizing ? styles.resizing : ''}`}>
      <AppRail active="agents" />

      {collapsed ? (
        <aside className={styles.mini} aria-label="Conversas com agentes (minimizado)">
          <button type="button" className={styles.iconBtn} aria-label="Expandir lista de agentes" title="Expandir lista" onClick={toggleCollapsed}>
            <Icon name="chevron" size={18} strokeWidth={2.2} />
          </button>
          <button type="button" className={styles.newBtn} aria-label="Novo agente" title="Novo agente" onClick={newAgent}>
            <Icon name="plus" size={20} strokeWidth={2.2} />
          </button>
          <div className={styles.miniList}>
            {rows.map((r) => (
              <button
                key={r.agent.id}
                type="button"
                className={`${styles.miniItem} ${r.agent.id === selected ? styles.miniOn : ''}`}
                title={r.agent.config.name}
                aria-label={r.agent.config.name}
                aria-current={r.agent.id === selected ? 'true' : undefined}
                onClick={() => select(r.agent.id)}
                onDoubleClick={() => openConversation(r.agent.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setCtx({ id: r.agent.id, x: e.clientX, y: e.clientY });
                }}
              >
                <RowAvatar agent={r.agent} size={44} />
                {r.unread > 0 && <span className={styles.miniUnread}>{r.unread}</span>}
              </button>
            ))}
          </div>
        </aside>
      ) : (
      <>
      <aside className={styles.side} style={{ width }} aria-label="Conversas com agentes">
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
            title="Novo agente"
            onClick={newAgent}
          >
            <Icon name="plus" size={20} strokeWidth={2.2} />
          </button>
          <button type="button" className={styles.iconBtn} aria-label="Minimizar lista de agentes" title="Minimizar lista" onClick={toggleCollapsed}>
            <Icon name="back" size={18} strokeWidth={2.2} />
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
              {s.rows.map((r) => (
                <ConvRow key={r.agent.id} row={r} on={r.agent.id === selected} onSelect={select} onOpen={openConversation} onMenu={setCtx} />
              ))}
            </section>
          ))}
          {agents.length > 0 && shown.length === 0 && <div className={styles.none}>{q ? 'Nenhum agente encontrado.' : 'Nenhuma conversa não lida.'}</div>}
          {agents.length === 0 && <div className={styles.none}>Nenhum agente ainda.</div>}
        </div>
      </aside>
      <div
        className={`${styles.handle} ${resizing ? styles.handleOn : ''}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar lista de agentes"
        aria-valuemin={SIDE_MIN}
        aria-valuemax={SIDE_MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={onResizeKey}
        onDoubleClick={() => {
          setWidth(SIDE_DEFAULT);
          localStorage.setItem(SIDE_KEY, String(SIDE_DEFAULT));
        }}
      />
      </>
      )}

      {ctx && agents.some((a) => a.id === ctx.id) && (
        <AgentContextMenu key={`${ctx.id}-${ctx.x}-${ctx.y}`} agent={agents.find((a) => a.id === ctx.id)!} x={ctx.x} y={ctx.y} onClose={() => setCtx(null)} />
      )}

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
