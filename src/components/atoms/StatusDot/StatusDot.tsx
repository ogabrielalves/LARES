import type { CSSProperties, ReactNode } from 'react';
import { STATUS_NAME, type StatusKind } from '@/utils/agentState';
import styles from './StatusDot.module.css';

type StatusDotProps = {
  kind: StatusKind;
  /** Tamanho em px (a altura; "digitando" é mais largo). */
  size?: number;
  /** Sem nome para leitores de tela (quando o texto do estado já está ao lado). */
  decorative?: boolean;
};

/** Cor de cada estado (variáveis do tema, definidas em tokens.css). */
export const STATUS_COLOR: Record<StatusKind, string> = {
  online: 'var(--sd-online)',
  digitando: 'var(--sd-digitando)',
  pensando: 'var(--sd-pensando)',
  terminal: 'var(--sd-terminal)',
  arquivos: 'var(--sd-arquivos)',
  web: 'var(--sd-arquivos)',
  espera: 'var(--sd-espera)',
  segundo: 'var(--sd-digitando)',
  comunicando: 'var(--sd-comunicando)',
  erro: 'var(--sd-erro)',
  concluido: 'var(--sd-online)',
  pausado: 'var(--sd-espera)',
  inativo: 'var(--sd-inativo)',
  offline: 'var(--sd-offline)',
};

const BRANCH = 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9';

/** Indicador de estado do agente: forma e movimento próprios para cada um dos 14 estados. */
export function StatusDot({ kind, size = 12, decorative = false }: StatusDotProps) {
  const px = size;
  const d = Math.round(px * 0.72);
  const dot = Math.max(3, Math.round(px * 0.3));
  const bw = Math.max(2, Math.round(px * 0.16));
  const glyph = Math.max(8, Math.round(px * 0.5));
  const svg = { width: px, height: px, viewBox: '0 0 24 24', 'aria-hidden': true } as const;
  const circle = (extra?: CSSProperties): CSSProperties => ({ width: d, height: d, ...extra });

  let body;
  switch (kind) {
    case 'online':
      return wrap(
        <span style={{ position: 'relative', width: d, height: d, display: 'inline-flex' }}>
          <span className={`${styles.abs} ${styles.pulse}`} style={{ inset: 0 }} />
          <span className={styles.disc} style={circle({ position: 'relative' })} />
        </span>,
      );
    case 'digitando':
      return wrap(
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: Math.max(2, Math.round(px * 0.16)), height: px }}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={styles.bounce} style={{ width: dot, height: dot }} />
          ))}
        </span>,
        Math.round(px * 1.6),
      );
    case 'pensando':
      return wrap(<span className={`${styles.ring} ${styles.spin}`} style={circle({ border: `${bw}px solid color-mix(in srgb, currentColor 20%, transparent)`, borderTopColor: 'currentColor' })} />);
    case 'terminal':
      return wrap(
        <svg {...svg} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 7l5 5-5 5" />
          <path className={styles.blink} d="M13 18h6" />
        </svg>,
      );
    case 'arquivos':
      return wrap(
        <svg {...svg} className={styles.wig} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
          <path d="M14 7l3 3" />
        </svg>,
      );
    case 'web':
      return wrap(<span className={`${styles.ring} ${styles.spin}`} style={circle({ border: `${bw}px dashed currentColor` })} />);
    case 'espera':
      return wrap(
        <span style={{ position: 'relative', width: d, height: d, display: 'inline-flex' }}>
          <span className={`${styles.abs} ${styles.pulse}`} style={{ inset: 0 }} />
          <span className={`${styles.disc} ${styles.glyph}`} style={circle({ position: 'relative', fontSize: glyph })}>?</span>
        </span>,
      );
    case 'segundo':
      return wrap(
        <svg {...svg} className={styles.breathe} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d={BRANCH} />
        </svg>,
      );
    case 'comunicando': {
      // Duas pontas e dois pontinhos que vão e voltam entre elas.
      const wc = Math.round(px * 1.9);
      const dd = Math.max(4, Math.round(px * 0.36));
      const dm = Math.max(3, Math.round(px * 0.22));
      const end = (side: 'left' | 'right'): CSSProperties => ({ position: 'absolute', [side]: 0, top: '50%', marginTop: -Math.max(2, Math.round(px * 0.18)), width: dd, height: dd, borderRadius: '50%', background: 'currentColor' });
      const mid = (cls: string, extra?: CSSProperties) => (
        <span className={cls} style={{ position: 'absolute', top: '50%', marginTop: -Math.max(1, Math.round(px * 0.11)), width: dm, height: dm, borderRadius: '50%', background: 'currentColor', ...extra }} />
      );
      return wrap(
        <span style={{ position: 'relative', display: 'inline-block', width: wc, height: px, ['--m' as string]: `${dm}px` }}>
          <span style={end('left')} />
          <span style={end('right')} />
          {mid(styles.xr)}
          {mid(styles.xl, { opacity: 0.7 })}
        </span>,
        wc,
      );
    }
    case 'erro':
      return wrap(<span className={`${styles.disc} ${styles.glyph} ${styles.shake}`} style={circle({ fontSize: glyph })}>!</span>);
    case 'concluido':
      body = (
        <span className={`${styles.disc} ${styles.pop}`} style={circle()}>
          <svg width={Math.round(px * 0.5)} height={Math.round(px * 0.5)} viewBox="0 0 24 24" fill="none" stroke="var(--st-on, #fff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      );
      return wrap(body);
    case 'pausado':
      return wrap(
        <svg {...svg} className={styles.breathe} fill="currentColor">
          <rect x="6" y="5" width="4" height="14" rx="1.2" />
          <rect x="14" y="5" width="4" height="14" rx="1.2" />
        </svg>,
      );
    case 'inativo':
      return wrap(
        <span className={styles.ring} style={circle({ border: `${bw}px solid currentColor`, position: 'relative' })}>
          <span className={styles.hand} style={{ width: Math.round(px * 0.26), height: bw }} />
        </span>,
      );
    case 'offline':
      return wrap(
        <span className={`${styles.ring} ${styles.flick}`} style={circle({ border: `${bw}px solid currentColor`, position: 'relative', opacity: 0.8 })}>
          <span style={{ position: 'absolute', left: '50%', top: '50%', width: Math.round(px * 0.8), height: bw, background: 'currentColor', borderRadius: 2, transform: 'translate(-50%, -50%) rotate(-45deg)' }} />
        </span>,
      );
  }

  function wrap(children: ReactNode, width = px) {
    return (
      <span
        className={styles.root}
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : STATUS_NAME[kind]}
        aria-hidden={decorative ? true : undefined}
        style={{ width, height: px, color: STATUS_COLOR[kind] }}
      >
        {children}
      </span>
    );
  }
}
