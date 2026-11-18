import styles from './StatusDot.module.css';

type StatusDotProps = { color?: string; size?: number; pulse?: boolean };

export function StatusDot({ color = 'var(--a-dot)', size = 10, pulse = false }: StatusDotProps) {
  return (
    <span
      className={`${styles.dot} ${pulse ? styles.pulse : ''}`}
      style={{ background: color, width: size, height: size }}
      aria-hidden="true"
    />
  );
}
