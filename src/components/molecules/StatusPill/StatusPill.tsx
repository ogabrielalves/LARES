import { StatusDot, STATUS_COLOR } from '@/components/atoms/StatusDot';
import type { StatusKind } from '@/utils/agentState';
import styles from './StatusPill.module.css';

type StatusPillProps = { kind: StatusKind; text: string; size?: 'md' | 'sm' };

/**
 * Pílula de estado: o indicador e o texto. Muda no mesmo lugar (a `key` refaz a entrada) e anuncia a troca
 * por `aria-live`: "Esperando você" é assertivo, o resto é educado.
 */
export function StatusPill({ kind, text, size = 'md' }: StatusPillProps) {
  return (
    <span
      key={kind}
      className={`${styles.pill} ${size === 'sm' ? styles.sm : ''}`}
      style={{ ['--c' as string]: STATUS_COLOR[kind] }}
      role="status"
      aria-live={kind === 'espera' || kind === 'erro' ? 'assertive' : 'polite'}
    >
      <StatusDot kind={kind} size={size === 'sm' ? 12 : 14} decorative />
      <span className={styles.text} style={kind === 'espera' || kind === 'erro' ? { color: 'var(--c)' } : undefined}>
        {text}
      </span>
    </span>
  );
}
