import styles from './ProgressBar.module.css';

type ProgressBarProps = {
  /** 0 a 100 */
  value: number;
  color: string;
  label: string;
  width?: number | string;
  bordered?: boolean;
  max?: number;
  now?: number;
};

export function ProgressBar({ value, color, label, width = '100%', bordered = false, max = 100, now }: ProgressBarProps) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now ?? value}
      className={`${styles.track} ${bordered ? styles.bordered : ''}`}
      style={{ width }}
    >
      <div className={styles.fill} style={{ width: `${value}%`, background: color }} />
    </div>
  );
}
