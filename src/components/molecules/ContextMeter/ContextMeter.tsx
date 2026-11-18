import { ProgressBar } from '@/components/atoms/ProgressBar';
import { contextColor, formatTokens, toPct } from '@/utils/usage';
import styles from './ContextMeter.module.css';

type ContextMeterProps = { used: number; window: number };

export function ContextMeter({ used, window: max }: ContextMeterProps) {
  const pct = toPct(used / max);
  return (
    <div className={styles.box}>
      <div className={styles.head}>
        <span className={styles.title}>Contexto</span>
        <span className={styles.pct}>{pct}%</span>
      </div>
      <ProgressBar value={pct} color={contextColor(pct)} label="Contexto usado" max={max} now={used} />
      <div className={styles.foot}>
        <span>{formatTokens(used)} de {formatTokens(max)} tokens</span>
        <span className={styles.left}>{formatTokens(Math.max(0, max - used))} livres</span>
      </div>
    </div>
  );
}
