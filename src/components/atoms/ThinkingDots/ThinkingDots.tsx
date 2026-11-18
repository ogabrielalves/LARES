import styles from './ThinkingDots.module.css';

export function ThinkingDots({ color = 'var(--a-dot)' }: { color?: string }) {
  return (
    <div className={styles.dots} aria-hidden="true">
      <span style={{ background: color }} />
      <span style={{ background: color, animationDelay: '0.2s' }} />
      <span style={{ background: color, animationDelay: '0.4s' }} />
    </div>
  );
}
