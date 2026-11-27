import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window';
import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi';
import { Icon } from '@/components/atoms/Icon';
import { onIslandState, requestIslandState, sendIslandAction, type IslandAgent, type IslandState } from '@/services/island';
import styles from './Island.module.css';

/** Margem transparente em volta da pílula (para a sombra não ser cortada). */
const PAD = 10;
const HIDDEN = new PhysicalPosition(-32000, -32000);

const isBusy = (a: IslandAgent) => a.status === 'thinking' || a.status === 'runningTool';

function tone(a: IslandAgent) {
  if (a.status === 'waitingUser') return styles.waiting;
  if (a.status === 'error') return styles.error;
  if (a.status === 'done') return styles.done;
  if (isBusy(a)) return styles.busy;
  return styles.quiet;
}

function Avatar({ a, size = 28 }: { a: IslandAgent; size?: number }) {
  return (
    <span className={`${styles.avatar} ${tone(a)}`} data-hue={a.color} style={{ width: size, height: size }}>
      <img src={a.avatar} alt="" draggable={false} />
    </span>
  );
}

/** Pílula flutuante no topo da tela com o que cada Claude está fazendo. Abre ao passar o mouse. */
export function Island() {
  const [state, setState] = useState<IslandState>({ enabled: false, agents: [] });
  const [hover, setHover] = useState(false);
  const [peek, setPeek] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const peekTimer = useRef<ReturnType<typeof setTimeout>>();
  const waitingIds = useRef<Set<string>>(new Set());

  const { agents, enabled } = state;
  const visible = enabled && agents.length > 0;
  const expanded = visible && (hover || peek);

  // Fundo transparente só nesta janela.
  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.documentElement.dataset.theme = 'dark';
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

  // A janela acompanha o tamanho da pílula e fica centralizada no topo do monitor principal.
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const win = getCurrentWindow();
    let raf = 0;
    const place = async () => {
      if (!visible) {
        await win.setPosition(HIDDEN).catch(() => undefined);
        return;
      }
      const w = Math.ceil(el.offsetWidth);
      const h = Math.ceil(el.offsetHeight);
      const mon = await primaryMonitor().catch(() => null);
      await win.setSize(new LogicalSize(w, h)).catch(() => undefined);
      if (mon) {
        const x = Math.round(mon.position.x + (mon.size.width - w * mon.scaleFactor) / 2);
        const y = Math.round(mon.position.y + 4 * mon.scaleFactor);
        await win.setPosition(new PhysicalPosition(x, y)).catch(() => undefined);
      }
    };
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => void place());
    });
    ro.observe(el);
    void place();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [visible]);

  const enter = () => {
    clearTimeout(leaveTimer.current);
    setHover(true);
  };
  const leave = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setHover(false), 250);
  };

  const open = (id?: string) => void sendIslandAction({ kind: 'open', id }).catch(() => undefined);
  const pause = (id: string) => void sendIslandAction({ kind: 'pause', id }).catch(() => undefined);

  const needs = agents.filter((a) => a.status === 'waitingUser');
  const busy = agents.filter(isBusy);
  const focus = needs[0] ?? busy[0] ?? agents.find((a) => a.status === 'error') ?? agents.find((a) => a.status === 'done') ?? null;
  const others = needs.length + busy.length - (focus && (focus.status === 'waitingUser' || isBusy(focus)) ? 1 : 0);

  return (
    <div ref={wrapRef} className={styles.wrap} style={{ padding: PAD }}>
      {visible && (
        <div
          className={`${styles.pill} ${expanded ? styles.open : ''} ${needs.length ? styles.alert : ''}`}
          onMouseEnter={enter}
          onMouseLeave={leave}
          role="region"
          aria-label="Claudios: o que os Claudes estão fazendo"
        >
          {!expanded ? (
            <button type="button" className={styles.summary} onClick={() => open(focus?.id)}>
              {focus ? (
                <>
                  <Avatar a={focus} />
                  <span className={styles.name}>{focus.name}</span>
                  <span className={`${styles.label} ${tone(focus)}`} data-hue={focus.color}>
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
            </button>
          ) : (
            <div className={styles.panel}>
              <div className={styles.head}>
                <span className={styles.brand}>Claudios</span>
                <span className={styles.count}>
                  {busy.length > 0 ? `${busy.length} trabalhando` : needs.length > 0 ? 'precisa de você' : 'tudo em dia'}
                </span>
                <button type="button" className={styles.link} onClick={() => open()}>
                  Abrir quadro
                </button>
              </div>
              <ul className={styles.list}>
                {agents.map((a) => (
                  <li key={a.id} className={styles.row} data-hue={a.color}>
                    <button type="button" className={styles.rowMain} onClick={() => open(a.id)} title={`Abrir conversa com ${a.name}`}>
                      <Avatar a={a} size={34} />
                      <span className={styles.rowText}>
                        <span className={styles.rowTop}>
                          <span className={styles.name}>{a.name}</span>
                          <span className={`${styles.label} ${tone(a)}`} data-hue={a.color}>
                            {isBusy(a) && <span className={styles.dot} />}
                            {a.label}
                          </span>
                        </span>
                        {a.detail && <span className={styles.detail}>{a.detail}</span>}
                      </span>
                    </button>
                    {isBusy(a) && (
                      <button type="button" className={styles.icon} onClick={() => pause(a.id)} title={`Pausar ${a.name}`} aria-label={`Pausar ${a.name}`}>
                        <Icon name="pause" size={14} />
                      </button>
                    )}
                    <button type="button" className={styles.icon} onClick={() => open(a.id)} aria-label={`Abrir conversa com ${a.name}`}>
                      <Icon name="arrowRight" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
