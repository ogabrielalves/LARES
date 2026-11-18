import { Icon } from '@/components/atoms/Icon';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { contextColor, formatTokens, toPct } from '@/utils/usage';
import styles from './ContextMeter.module.css';

type ContextMeterProps = {
  used: number;
  window: number;
  /** Se vier, mostra o botão "Compactar contexto". */
  onCompact?: () => void;
  compacting?: boolean;
  canCompact?: boolean;
};

export function ContextMeter({ used, window: max, onCompact, compacting = false, canCompact = true }: ContextMeterProps) {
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
      {onCompact && (
        <button type="button" className={styles.compact} disabled={compacting || !canCompact} onClick={onCompact}>
          {compacting ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="compress" size={15} />}
          {compacting ? 'Compactando…' : 'Compactar contexto'}
        </button>
      )}
    </div>
  );
}
