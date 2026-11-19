import { useEffect, useState } from 'react';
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
  /** Se vier, mostra o botão "Limpar tudo" (pede um segundo clique para confirmar). */
  onClear?: () => void;
  canClear?: boolean;
};

export function ContextMeter({ used, window: max, onCompact, compacting = false, canCompact = true, onClear, canClear = true }: ContextMeterProps) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = window.setTimeout(() => setConfirming(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirming]);
  useEffect(() => {
    if (!canClear) setConfirming(false);
  }, [canClear]);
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
      {(onCompact || onClear) && (
        <div className={styles.actions}>
          {onCompact && (
            <button type="button" className={styles.compact} title="Resume a conversa para liberar contexto" disabled={compacting || !canCompact} onClick={onCompact}>
              {compacting ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="compress" size={15} />}
              {compacting ? 'Compactando…' : 'Compactar'}
            </button>
          )}
          {onClear && (
            <button
              type="button"
              className={`${styles.compact} ${confirming ? styles.danger : ''}`}
              title="Apaga a conversa e zera o contexto (/clear)"
              disabled={!canClear}
              onClick={() => {
                if (!confirming) return setConfirming(true);
                setConfirming(false);
                onClear();
              }}
            >
              <Icon name={confirming ? 'check' : 'trash'} size={15} />
              {confirming ? 'Confirmar?' : 'Limpar tudo'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
