import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { primaryMonitor } from '@tauri-apps/api/window';
import { EngineIcon, engineName, engineShort } from '@/components/atoms/EngineIcon';
import { CharacterImg } from '@/components/atoms/CharacterImg';
import { Icon } from '@/components/atoms/Icon';
import { StatusDot } from '@/components/atoms/StatusDot';
import { isActivity } from '@/utils/agentState';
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
const PAD = 16;
/** Duração da animação de abrir/fechar (igual ao CSS). */
const ANIM_MS = 560;

type Size = { w: number; h: number };

export const isBusy = (a: IslandAgent) => a.status === 'thinking' || a.status === 'runningTool' || isActivity(a.kind);

export function toneClass(a: IslandAgent, s: Record<string, string>) {
  if (a.kind === 'espera') return s.waiting;
  if (a.kind === 'erro') return s.error;
  if (a.kind === 'concluido') return s.done;
  if (isBusy(a)) return s.busy;
  return s.quiet;
}

/** Avatar redondo com a bolinha de status no canto. */
function Avatar({ a, size = 30 }: { a: IslandAgent; size?: number }) {
  return (
    <span className={`${styles.avatar} ${toneClass(a, styles)}`} data-hue={a.color} style={{ width: size, height: size }}>
      <CharacterImg src={a.avatar} blinkSrc={a.avatarBlink} />
      <span className={styles.badge}>
        <StatusDot kind={a.kind} size={12} />
      </span>
    </span>
  );
}

/** "2 trabalhando · 1 aguardando você" (ou como estão todos). */
function summaryText(agents: IslandAgent[]): string {
  const working = agents.filter(isBusy).length;
  const waiting = agents.filter((a) => a.kind === 'espera').length;
  const parts: string[] = [];
  if (working) parts.push(`${working} trabalhando`);
  if (waiting) parts.push(`${waiting} aguardando você`);
  if (parts.length) return parts.join(' · ');
  const errors = agents.filter((a) => a.kind === 'erro').length;
  if (errors) return `${errors} com erro`;
  return `${agents.length} ${agents.length === 1 ? 'agente' : 'agentes'} · tudo em dia`;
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
  // Quer abrir (mouse em cima ou alguém precisa de você). Só abre de fato depois que a janela
  // já cresceu, para a animação não aparecer cortada.
  const want = visible && (hover || peek);
  const [sizedBig, setSizedBig] = useState(false);
  const expanded = want && sizedBig;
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
    const now = new Set(agents.filter((a) => a.kind === 'espera').map((a) => a.id));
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
  const big = want || expanded || settling;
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
      // Um quadro para o servidor gráfico aplicar o tamanho novo antes de animar.
      if (!cancelled) requestAnimationFrame(() => !cancelled && setSizedBig(big));
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, winW, winH, sum.w, big]);

  const enter = () => {
    clearTimeout(leaveTimer.current);
    setHover(true);
  };
  const leave = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setHover(false), 220);
  };

  const open = (id?: string) => void sendIslandAction({ kind: 'open', id }).catch(() => undefined);

  const needs = agents.filter((a) => a.kind === 'espera');
  // Quem precisa de você aparece primeiro na pilha de avatares.
  const focus = needs[0] ?? agents.find(isBusy) ?? null;
  const stack = [...needs, ...agents.filter((a) => a.kind !== 'espera')].slice(0, 5);

  const head = (open: boolean) => (
    <div className={styles.summary}>
      <span className={styles.stack}>
        {stack.map((a) => (
          <Avatar key={a.id} a={a} />
        ))}
      </span>
      <span className={styles.sumText}>{summaryText(agents)}</span>
      <Icon name="chevron" size={16} style={{ flex: 'none', transform: open ? 'rotate(-90deg)' : 'rotate(90deg)', transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)' }} />
    </div>
  );

  const summary = head(false);

  const panel = (
    <div className={styles.panel}>
      <button type="button" className={styles.panelHead} onClick={() => open()} title="Abrir o LARES" tabIndex={expanded ? 0 : -1}>
        {head(true)}
      </button>
      <ul className={styles.list}>
        {agents.map((a, i) => (
          <li key={a.id} className={styles.row} data-hue={a.color} style={{ '--i': i } as React.CSSProperties}>
            <button type="button" className={styles.rowMain} onClick={() => open(a.id)} title={`Abrir conversa com ${a.name}`} tabIndex={expanded ? 0 : -1}>
              <Avatar a={a} size={36} />
              <span className={styles.rowText}>
                <span className={styles.rowTop}>
                  <span className={styles.name}>{a.name}</span>
                  <span className={styles.engine}>
                    <EngineIcon engine={a.engine} size={14} />
                    {engineShort(a.engine)}
                  </span>
                </span>
                {a.detail && <span className={styles.detail}>{a.detail}</span>}
              </span>
              <span className={`${styles.pillTag} ${toneClass(a, styles)}`} title={engineName(a.engine)}>
                <StatusDot kind={a.kind} size={12} decorative />
                {a.label}
              </span>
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
            aria-label="Ilha dos agentes"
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
