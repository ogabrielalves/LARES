import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { primaryMonitor } from '@tauri-apps/api/window';
import { CharacterImg } from '@/components/atoms/CharacterImg';
import { Icon } from '@/components/atoms/Icon';
import {
  hideOverlay,
  onIslandState,
  placeOverlay,
  requestIslandState,
  sendIslandAction,
  watchCursorOut,
  type IslandState,
} from '@/services/island';
import { isBusy, toneClass } from './Island';
import './theme.css';
import styles from './Dock.module.css';

/** Largura da barra, do cartão e o espaço entre eles (iguais ao CSS). */
const BAR_W = 66;
const CARD_W = 300;
const GAP = 16;
/** Distância da barra até a borda da tela. */
const EDGE = 12;
/** Margem para a sombra. */
const PAD = 18;
const CARD_MIN_H = 180;
/** "Agente" em que o mouse está quando é o botão de novo agente. */
const NEW = '__novo__';
/** A janela só encolhe depois que o cartão terminou de esmaecer. */
const SETTLE_MS = 380;

/** Dock de agentes flutuando na borda direita da tela (referência V2). */
export function Dock() {
  const [state, setState] = useState<IslandState>({ enabled: false, dock: false, theme: 'dark', agents: [] });

  // Mesmo tema (claro/escuro) que o usuário escolheu no app.
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [inside, setInside] = useState(false);
  const [wide, setWide] = useState(false);
  /** A janela já está larga (o cartão só aparece depois disso, para não sair cortado). */
  const [sizedWide, setSizedWide] = useState(false);
  const [barH, setBarH] = useState(0);
  const [cardTop, setCardTop] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLElement>());
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();

  const { agents, dock } = state;
  const visible = dock;
  const hovered = agents.find((a) => a.id === hoverId) ?? null;
  const showCard = inside && (hovered !== null || hoverId === NEW);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const un = onIslandState(setState);
    void requestIslandState().catch(() => undefined);
    return () => void un.then((fn) => fn());
  }, []);

  // Se o mouse sair rápido demais (sem "mouseleave"), o cartão fecha do mesmo jeito.
  useEffect(() => {
    if (!inside) return;
    return watchCursorOut(() => {
      setInside(false);
      setHoverId(null);
    });
  }, [inside]);

  // Dock desligado: esquece o mouse, para voltar fechado quando for religado.
  useEffect(() => {
    if (visible) return;
    setInside(false);
    setHoverId(null);
  }, [visible]);

  // Altura da barra (muda com o número de Claudes).
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const read = () => setBarH(Math.ceil(el.offsetHeight));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible]);

  // A janela só fica larga (com espaço para o cartão) enquanto o mouse está no dock.
  useEffect(() => {
    if (showCard) {
      clearTimeout(settleTimer.current);
      setWide(true);
      return;
    }
    settleTimer.current = setTimeout(() => setWide(false), SETTLE_MS);
    return () => clearTimeout(settleTimer.current);
  }, [showCard]);

  const winW = PAD + BAR_W + EDGE + (wide ? CARD_W + GAP : 0);
  const winH = Math.max(barH + PAD * 2, wide ? CARD_MIN_H : 0);

  // Presa à borda direita, no meio da altura do monitor principal.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!visible || barH === 0) {
        await hideOverlay().catch(() => undefined);
        return;
      }
      const mon = await primaryMonitor().catch(() => null);
      if (cancelled || !mon) return;
      const k = mon.scaleFactor;
      const x = mon.position.x + mon.size.width - winW * k;
      const y = mon.position.y + (mon.size.height - winH * k) / 2;
      await placeOverlay(x, y, winW * k, winH * k).catch(() => undefined);
      if (!cancelled) requestAnimationFrame(() => !cancelled && setSizedWide(wide));
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, winW, winH, barH, wide]);

  // O cartão fica na altura do Claude em que o mouse está.
  useLayoutEffect(() => {
    if (!hoverId) return;
    const item = itemRefs.current.get(hoverId);
    if (!item) return;
    const r = item.getBoundingClientRect();
    const h = cardRef.current?.offsetHeight ?? 120;
    const center = r.top + r.height / 2;
    setCardTop(Math.max(8, Math.min(center - h / 2, winH - h - 8)));
  }, [hoverId, winH, hovered?.detail, hovered?.label, showCard]);

  const enter = () => {
    clearTimeout(leaveTimer.current);
    setInside(true);
  };
  const leave = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => {
      setInside(false);
      setHoverId(null);
    }, 180);
  };

  const act = (a: Parameters<typeof sendIslandAction>[0]) => void sendIslandAction(a).catch(() => undefined);

  if (!visible) return null;

  const cardStatus = (a: NonNullable<typeof hovered>) => {
    if (a.status === 'done') return { tone: 'done', text: 'Terminou' };
    if (a.status === 'waitingUser') return { tone: 'wait', text: 'Aguardando você' };
    if (a.status === 'error') return { tone: 'err', text: 'Erro' };
    if (isBusy(a)) return { tone: 'live', text: a.label };
    return { tone: 'quiet', text: a.label };
  };

  return (
    <div className={styles.stage} style={{ width: winW, height: winH }} onMouseEnter={enter} onMouseLeave={leave}>
      {(hovered || hoverId === NEW) && (
        <div ref={cardRef} className={`${styles.card} ${showCard && sizedWide ? styles.cardOn : ''}`} style={{ top: cardTop, right: BAR_W + EDGE + GAP }} role="status">
          {hovered ? (
            <div className={styles.cardBox}>
              <div className={styles.cardHead}>
                <span className={styles.cardName}>{hovered.name}</span>
                <span className={styles.cardStatus} data-tone={cardStatus(hovered).tone}>
                  {cardStatus(hovered).tone === 'done' && <Icon name="check" size={13} strokeWidth={3} />}
                  {cardStatus(hovered).tone === 'live' && <span className={styles.dot} />}
                  {cardStatus(hovered).tone === 'wait' && <Icon name="bell" size={13} />}
                  {cardStatus(hovered).text}
                </span>
              </div>
              {hovered.detail && <p className={styles.cardDetail}>{hovered.detail}</p>}
              <div className={styles.cardActions}>
                <button type="button" className={styles.cardCta} onClick={() => act({ kind: 'open', id: hovered.id })}>
                  Abrir conversa <Icon name="arrowRight" size={14} strokeWidth={2.4} />
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.tip}>Novo agente</div>
          )}
        </div>
      )}

      <div className={styles.barWrap} style={{ top: (winH - barH) / 2, right: EDGE }}>
        <div ref={barRef} className={styles.bar} role="toolbar" aria-label="Dock dos agentes" aria-orientation="vertical">
          {agents.map((a, i) => (
            <button
              key={a.id}
              ref={(el) => {
                if (el) itemRefs.current.set(a.id, el);
                else itemRefs.current.delete(a.id);
              }}
              type="button"
              className={`${styles.item} ${toneClass(a, styles)} ${hoverId === a.id ? styles.itemOn : ''}`}
              data-hue={a.color}
              style={{ animationDelay: `${i * 0.05}s` }}
              onMouseEnter={() => setHoverId(a.id)}
              onFocus={() => {
                enter();
                setHoverId(a.id);
              }}
              onClick={() => act({ kind: 'open', id: a.id })}
              aria-label={`${a.name}, ${a.label}`}
            >
              <CharacterImg src={a.avatar} blinkSrc={a.avatarBlink} />
              <span className={styles.badge} aria-hidden="true" />
            </button>
          ))}
          {agents.length > 0 && <span className={styles.sep} aria-hidden="true" />}
          <button
            type="button"
            ref={(el) => {
              if (el) itemRefs.current.set(NEW, el);
              else itemRefs.current.delete(NEW);
            }}
            className={`${styles.add} ${hoverId === NEW ? styles.itemOn : ''}`}
            onClick={() => act({ kind: 'new' })}
            onMouseEnter={() => setHoverId(NEW)}
            onFocus={() => {
              enter();
              setHoverId(NEW);
            }}
            aria-label="Novo agente"
          >
            <Icon name="plus" size={20} strokeWidth={2.2} />
          </button>
        </div>
      </div>
    </div>
  );
}
