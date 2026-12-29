import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/atoms/Button';
import { FolderSection } from '@/components/organisms/Folders';
import { useFoldersStore } from '@/stores/foldersStore';
import { Icon } from '@/components/atoms/Icon';
import { AppRail } from '@/components/organisms/AppRail';
import { AgentChat, AgentContextMenu } from '@/components/organisms/AgentChat';
import { Bot } from '@/components/organisms/Bot';
import { ScreenControlBanner } from '@/components/organisms/ScreenControlBanner';
import { useAgentStatus } from '@/hooks/useAgentStatus';
import { useDragToFolder } from '@/hooks/useDragToFolder';
import { useAgentList } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { isActivity } from '@/utils/agentState';
import { lastAt, listTime, previewOf, unreadCount } from '@/utils/chat';
import { folderName } from '@/utils/labels';
import { windowGap } from '@/utils/roundedWindow';
import styles from './AgentsPage.module.css';

type Tab = 'todos' | 'precisam';

const SIDE_MIN = 320;
const SIDE_MAX = 560;
const SIDE_DEFAULT = 340;
const SIDE_KEY = 'lares.sideWidth';
const SIDE_COLLAPSED_KEY = 'lares.sideCollapsed';

function loadWidth() {
  const n = Number(localStorage.getItem(SIDE_KEY));
  return Number.isFinite(n) && n > 0 ? Math.min(SIDE_MAX, Math.max(SIDE_MIN, n)) : SIDE_DEFAULT;
}

type Row = { agent: Agent; at: number | null; unread: number; needs: boolean; working: boolean; preview: string };

/** Avatar do agente com a bolinha do estado: verde trabalhando, âmbar esperando você, vermelho erro, cinza parado. */
function RowAvatar({ agent, size }: { agent: Agent; size: number }) {
  const { kind, text } = useAgentStatus(agent);
  const tone = kind === 'espera' ? 'ask' : kind === 'erro' ? 'err' : isActivity(kind) ? 'done' : 'idle';
  return (
    <div className={styles.rowAvatar}>
      <Bot color={agent.config.color} accessory={agent.config.accessory} size={size} round label="" />
      <span className={styles.rowDot} data-tone={tone} role="img" aria-label={text} title={text} />
    </div>
  );
}

/** Linha de baixo da conversa: o estado em texto quando há atividade ou o agente não está disponível; senão a prévia. */
function RowLine({ agent, preview }: { agent: Agent; preview: string }) {
  const { kind, text } = useAgentStatus(agent);
  // Atividade, erro, pausa e ausência dizem o estado; no resto (online, concluído, esperando) vale a prévia da conversa.
  const says = isActivity(kind) || kind === 'erro' || kind === 'pausado' || kind === 'inativo' || kind === 'offline';
  const shown = says ? text : preview;
  return <span className={styles.rowPreview}>{shown}</span>;
}

/**
 * Uma conversa da lista. Memoizada: enquanto um agente escreve, só a linha dele se refaz
 * (as outras recebem o mesmo agente e a mesma prévia).
 */
const ConvRow = memo(function ConvRow({
  row: { agent: a, at, unread: n, preview },
  on,
  compact = false,
  onDrag,
  onSelect,
  onOpen,
  onMenu,
}: {
  row: Row;
  on: boolean;
  /** Dentro de uma pasta: menor. */
  compact?: boolean;
  /** Começa a arrastar para uma pasta (só quando a lista está organizada por pastas). */
  onDrag?: (e: React.PointerEvent<HTMLElement>, id: string) => void;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onMenu: (m: { id: string; x: number; y: number }) => void;
}) {
  return (
    <button
      type="button"
      className={`${styles.row} ${compact ? styles.rowCompact : ''} ${on ? styles.rowOn : ''}`}
      aria-current={on ? 'true' : undefined}
      onPointerDown={onDrag && ((e) => onDrag(e, a.id))}
      onClick={() => onSelect(a.id)}
      onDoubleClick={() => onOpen(a.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ id: a.id, x: e.clientX, y: e.clientY });
      }}
      title="Clique duas vezes para abrir em tela cheia"
    >
      <RowAvatar agent={a} size={compact ? 36 : 44} />
      <div className={styles.rowBody}>
        <div className={styles.rowTop}>
          <span className={styles.rowName}>{a.config.name}</span>
          {a.config.title && <span className={styles.rowTitle} title={a.config.title}>{a.config.title}</span>}
          <span className={styles.rowTime}>{listTime(at)}</span>
        </div>
        <div className={styles.rowBottom}>
          <RowLine agent={a} preview={preview} />
          {n > 0 && (
            <span className={styles.unread} aria-label={`${n} ${n === 1 ? 'mensagem nova' : 'mensagens novas'}`}>
              {n}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}, (p, q) => p.onDrag === q.onDrag && p.on === q.on && p.compact === q.compact && p.row.agent === q.row.agent && p.row.at === q.row.at && p.row.unread === q.row.unread && p.row.needs === q.row.needs && p.row.preview === q.row.preview);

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

  const folders = useFoldersStore((s) => s.folders);
  const folderOf = useFoldersStore((s) => s.of);
  const setAllOpen = useFoldersStore((s) => s.setAllOpen);

  const q = query.trim().toLowerCase();
  // A busca acha pelo agente, pela conversa, pela pasta do projeto e pela pasta da lista.
  const matches = (text: string) => text.toLowerCase().includes(q);
  const visible = rows.filter(
    (r) =>
      !q ||
      matches(r.agent.config.name) ||
      matches(r.preview) ||
      matches(folderName(r.agent.config.projectPath)) ||
      folders.some((f) => f.id === folderOf[r.agent.id] && matches(f.name)),
  );
  const needsTotal = rows.filter((r) => r.needs).length;

  const needs = visible.filter((r) => r.needs);
  const unread = visible.filter((r) => !r.needs && r.unread > 0);
  const rest = visible.filter((r) => !r.needs && r.unread === 0);
  const sections = [
    { key: 'needs', title: 'Precisa de você', rows: needs, tone: styles.cntAsk },
    { key: 'unread', title: 'Não lidas', rows: unread, tone: styles.cntPrim },
    { key: 'rest', title: 'Recentes', rows: rest, tone: styles.cntSoft },
  ];
  const shown = sections.filter((s) => s.rows.length > 0);

  // Com pastas, a aba "Todos" é organizada por elas; "Precisam de você" é uma lista corrida.
  const byFolder = tab === 'todos' && folders.length > 0;
  const inFolder = (folderId: string) => visible.filter((r) => folderOf[r.agent.id] === folderId);
  const loose = visible.filter((r) => !folders.some((f) => f.id === folderOf[r.agent.id]));
  const shownFolders = folders.filter((f) => !q || matches(f.name) || inFolder(f.id).length > 0);
  const allOpen = folders.every((f) => f.open);
  const nothing = byFolder
    ? !!q && visible.length === 0 && shownFolders.length === 0
    : tab === 'precisam'
      ? needs.length === 0
      : shown.length === 0;
  const { drag, start } = useDragToFolder();
  const dragged = drag ? agents.find((a) => a.id === drag.id) : undefined;
  const convRow = (r: Row, compact = false) => (
    <ConvRow key={r.agent.id} row={r} compact={compact} onDrag={byFolder ? start : undefined} on={r.agent.id === selected} onSelect={select} onOpen={openConversation} onMenu={setCtx} />
  );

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
        <div className={styles.head} data-tauri-drag-region>
          <h1 className={styles.headTitle} data-tauri-drag-region>Agentes</h1>
          <button type="button" className={styles.folderBtn} aria-label="Nova pasta" title="Nova pasta" onClick={() => openModal({ name: 'folder' })}>
            <Icon name="folderNew" size={18} strokeWidth={1.9} />
            Pasta
          </button>
          <button type="button" className={styles.agentBtn} aria-label="Novo agente" title="Novo agente" onClick={newAgent}>
            <Icon name="plus" size={17} strokeWidth={2.4} />
            Agente
          </button>
        </div>
        <div className={styles.searchRow}>
          <label htmlFor="busca-agente" className={styles.srOnly}>
            Buscar agente ou pasta
          </label>
          <div className={styles.search}>
            <Icon name="search" size={17} />
            <input id="busca-agente" type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar agente ou pasta" />
          </div>
        </div>

        <div role="tablist" aria-label="Filtro" className={styles.tabs}>
          {(
            [
              ['todos', 'Todos', rows.length],
              ['precisam', 'Precisam de você', needsTotal],
            ] as const
          ).map(([key, label, n]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`${styles.tab} ${tab === key ? styles.tabOn : ''}`} onClick={() => setTab(key)}>
              {label}
              {n > 0 && <span className={styles.tabCount}>{n}</span>}
            </button>
          ))}
        </div>

        <div className={`${styles.list} ${drag ? styles.dragging : ''}`} data-drag-list>
          {byFolder && (
            <>
              {shownFolders.length > 0 && (
                <div className={styles.foldersHead}>
                  <h2>Pastas</h2>
                  {!q && (
                    <button type="button" onClick={() => setAllOpen(!allOpen)}>
                      {allOpen ? 'Recolher tudo' : 'Expandir tudo'}
                    </button>
                  )}
                </div>
              )}
              {shownFolders.map((f) => {
                const list = inFolder(f.id);
                return (
                  <FolderSection key={f.id} folder={f} count={list.length} needs={list.some((r) => r.needs)} forceOpen={!!q} dropping={drag?.over === f.id}>
                    {list.map((r) => convRow(r, true))}
                  </FolderSection>
                );
              })}
              {(loose.length > 0 || drag) && (
                <section className={drag?.over === '' ? styles.dropLoose : undefined} data-drop="">
                  <h2 className={`${styles.sectionTitle} ${styles.looseTitle}`}>
                    Sem pasta
                    <span className={`${styles.cnt} ${styles.cntSoft}`}>{loose.length}</span>
                  </h2>
                  {loose.map((r) => convRow(r))}
                  {loose.length === 0 && <div className={styles.dropHint}>Solte aqui para tirar da pasta</div>}
                </section>
              )}
            </>
          )}
          {tab === 'precisam' && <section className={styles.section}>{needs.map((r) => convRow(r))}</section>}
          {tab === 'todos' && !byFolder && shown.map((s) => (
            <section key={s.key} className={styles.section}>
              <h2 className={styles.sectionTitle}>
                {s.title}
                <span className={`${styles.cnt} ${s.tone}`}>{s.rows.length}</span>
              </h2>
              {s.rows.map((r) => convRow(r))}
            </section>
          ))}
          {agents.length > 0 && nothing && <div className={styles.none}>{q ? 'Nenhum agente encontrado.' : 'Ninguém precisa de você agora.'}</div>}
          {agents.length === 0 && !byFolder && <div className={styles.none}>Nenhum agente ainda.</div>}
        </div>
      </aside>
      <div className={styles.edge}>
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
        <button type="button" className={styles.collapseBtn} aria-label="Minimizar lista de agentes" title="Minimizar lista" onClick={toggleCollapsed}>
          <Icon name="back" size={14} strokeWidth={2.4} />
        </button>
      </div>
      </>
      )}

      {drag &&
        dragged &&
        createPortal(
          <div className={styles.ghost} style={{ left: drag.x - windowGap() + 12, top: drag.y - windowGap() + 8 }} aria-hidden="true">
            <Bot color={dragged.config.color} accessory={dragged.config.accessory} size={28} round label="" />
            {dragged.config.name}
          </div>,
          document.body,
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
