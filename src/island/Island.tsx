import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { primaryMonitor } from '@tauri-apps/api/window';
import { Icon } from '@/components/atoms/Icon';
import {
  hideOverlay,
  onIslandState,
  placeOverlay,
  requestIslandState,
  sendIslandAction,
  watchCursorOut,
  type IslandAgent,
  type IslandState,
} from '@/services/island';
import './theme.css';
import styles from './Island.module.css';

/** Margem transparente em volta da pílula (para a sombra não ser cortada). */
const PAD = 12;
/** Duração da animação de abrir/fechar (igual ao CSS). */
const ANIM_MS = 460;

type Size = { w: number; h: number };

export const isBusy = (a: IslandAgent) => a.status === 'thinking' || a.status === 'runningTool';

export function toneClass(a: IslandAgent, s: Record<string, string>) {
  if (a.status === 'waitingUser') return s.waiting;
  if (a.status === 'error') return s.error;
  if (a.status === 'done') return s.done;
  if (isBusy(a)) return s.busy;
  return s.quiet;
}

function Avatar({ a, size = 28 }: { a: IslandAgent; size?: number }) {
  return (
    <span className={`${styles.avatar} ${toneClass(a, styles)}`} data-hue={a.color} style={{ width: size, height: size }}>
      <img src={a.avatar} alt="" draggable={false} />
    </span>
  );
}

function useSize(ref: React.RefObject<HTMLElement>): Size {
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: Math.ceil(el.offsetWidth), h: Math.ceil(el.offsetHeight) });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** Pílula flutuante no topo da tela com o que cada Claude está fazendo. Abre ao passar o mouse. */
export function Island() {
  const [state, setState] = useState<IslandState>({ enabled: false, dock: false, theme: 'dark', agents: [] });

  // Mesmo tema (claro/escuro) que o usuário escolheu no app.
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);
  const [hover, setHover] = useState(false);
  const [peek, setPeek] = useState(false);
  const [settling, setSettling] = useState(false);
  const sumRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const peekTimer = useRef<ReturnType<typeof setTimeout>>();
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  const waitingIds = useRef<Set<string>>(new Set());

  const { agents, enabled } = state;
  const visible = enabled && agents.length > 0;
  const expanded = visible && (hover || peek);
  const sum = useSize(sumRef);
  const pan = useSize(panRef);

  // Fundo transparente só nesta janela.
  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const un = onIslandState(setState);
    void requestIslandState().catch(() => undefined);
    return () => void un.then((fn) => fn());
  }, []);

  // Alguém passou a precisar de você: a ilha abre sozinha por alguns segundos.
  useEffect(() => {
    const now = new Set(agents.filter((a) => a.status === 'waitingUser').map((a) => a.id));
    const fresh = [...now].some((id) => !waitingIds.current.has(id));
    waitingIds.current = now;
    if (fresh) {
      setPeek(true);
      clearTimeout(peekTimer.current);
      peekTimer.current = setTimeout(() => setPeek(false), 4000);
    }
  }, [agents]);

  // Se o mouse sair rápido demais (sem "mouseleave"), a ilha fecha do mesmo jeito.
  useEffect(() => {
    if (!hover) return;
    return watchCursorOut(() => setHover(false));
  }, [hover]);

  // Desligada ou sem Claudes: esquece o mouse, para voltar fechada.
  useEffect(() => {
    if (!visible) setHover(false);
  }, [visible]);

  // Ao fechar, a janela só encolhe depois que a animação termina.
  useEffect(() => {
    if (expanded) {
      clearTimeout(settleTimer.current);
      setSettling(false);
      return;
    }
    setSettling(true);
    settleTimer.current = setTimeout(() => setSettling(false), ANIM_MS);
    return () => clearTimeout(settleTimer.current);
  }, [expanded]);

  // A janela tem o tamanho da maior forma durante a animação e fica centralizada no topo.
  const big = expanded || settling;
  const winW = (big ? Math.max(sum.w, pan.w) : sum.w) + PAD * 2;
  const winH = (big ? Math.max(sum.h, pan.h) : sum.h) + PAD * 2;
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!visible || sum.w === 0) {
        await hideOverlay().catch(() => undefined);
        return;
      }
      const mon = await primaryMonitor().catch(() => null);
      if (cancelled || !mon) return;
      const k = mon.scaleFactor;
      const x = mon.position.x + (mon.size.width - winW * k) / 2;
      await placeOverlay(x, mon.position.y + 2 * k, winW * k, winH * k).catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, winW, winH, sum.w]);

  const enter = () => {
    clearTimeout(leaveTimer.current);
    setHover(true);
  };
  const leave = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setHover(false), 220);
  };

  const open = (id?: string) => void sendIslandAction({ kind: 'open', id }).catch(() => undefined);
  const pause = (id: string) => void sendIslandAction({ kind: 'pause', id }).catch(() => undefined);

  const needs = agents.filter((a) => a.status === 'waitingUser');
  const busy = agents.filter(isBusy);
  const focus = needs[0] ?? busy[0] ?? agents.find((a) => a.status === 'error') ?? agents.find((a) => a.status === 'done') ?? null;
  const others = needs.length + busy.length - (focus && (focus.status === 'waitingUser' || isBusy(focus)) ? 1 : 0);

  const summary = (
    <div className={styles.summary}>
      {focus ? (
        <>
          <Avatar a={focus} />
          <span className={styles.name}>{focus.name}</span>
          <span className={`${styles.label} ${toneClass(focus, styles)}`} data-hue={focus.color}>
            {isBusy(focus) && <span className={styles.dot} />}
            {focus.status === 'waitingUser' && <Icon name="bell" size={13} />}
            {focus.status === 'done' && <Icon name="check" size={13} />}
            {focus.label}
          </span>
          {others > 0 && <span className={styles.more}>+{others}</span>}
        </>
      ) : (
        <>
          <span className={styles.stack}>
            {agents.slice(0, 3).map((a) => (
              <Avatar key={a.id} a={a} size={24} />
            ))}
          </span>
          <span className={styles.name}>Claudios</span>
          <span className={`${styles.label} ${styles.quiet}`}>
            {agents.length} {agents.length === 1 ? 'pronto' : 'prontos'}
          </span>
        </>
      )}
    </div>
  );

  const panel = (
    <div className={styles.panel}>
      <div className={styles.head}>
        <span className={styles.brand}>Claudios</span>
        <span className={styles.count}>
          {busy.length > 0 ? `${busy.length} trabalhando` : needs.length > 0 ? 'precisa de você' : 'tudo em dia'}
        </span>
        <button type="button" className={styles.link} onClick={() => open()} tabIndex={expanded ? 0 : -1}>
          Abrir agentes
        </button>
      </div>
      <ul className={styles.list}>
        {agents.map((a, i) => (
          <li key={a.id} className={styles.row} data-hue={a.color} style={{ '--i': i } as React.CSSProperties}>
            <button type="button" className={styles.rowMain} onClick={() => open(a.id)} title={`Abrir conversa com ${a.name}`} tabIndex={expanded ? 0 : -1}>
              <Avatar a={a} size={34} />
              <span className={styles.rowText}>
                <span className={styles.rowTop}>
                  <span className={styles.name}>{a.name}</span>
                  <span className={`${styles.label} ${toneClass(a, styles)}`} data-hue={a.color}>
                    {isBusy(a) && <span className={styles.dot} />}
                    {a.label}
                  </span>
                </span>
                {a.detail && <span className={styles.detail}>{a.detail}</span>}
              </span>
            </button>
            {isBusy(a) && (
              <button type="button" className={styles.icon} onClick={() => pause(a.id)} title={`Pausar ${a.name}`} aria-label={`Pausar ${a.name}`} tabIndex={expanded ? 0 : -1}>
                <Icon name="pause" size={14} />
              </button>
            )}
            <button type="button" className={styles.icon} onClick={() => open(a.id)} aria-label={`Abrir conversa com ${a.name}`} tabIndex={expanded ? 0 : -1}>
              <Icon name="arrowRight" size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  const pillSize = expanded ? pan : sum;

  return (
    <>
      {/* Medidas das duas formas (invisíveis), para animar o tamanho da pílula. */}
      <div className={styles.measure} aria-hidden="true">
        <div ref={sumRef}>{summary}</div>
        <div ref={panRef}>{panel}</div>
      </div>

      {visible && (
        <div className={styles.stage} style={{ width: winW, height: winH, padding: PAD }}>
          <div
            className={`${styles.pill} ${expanded ? styles.open : ''} ${needs.length ? styles.alert : ''}`}
            style={{ width: pillSize.w || undefined, height: pillSize.h || undefined }}
            onMouseEnter={enter}
            onMouseLeave={leave}
            role="region"
            aria-label="Claudios: o que os Claudes estão fazendo"
          >
            <button
              type="button"
              className={styles.layerSummary}
              onClick={() => open(focus?.id)}
              tabIndex={expanded ? -1 : 0}
              aria-hidden={expanded}
            >
              {summary}
            </button>
            <div className={styles.layerPanel} aria-hidden={!expanded}>
              {panel}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
