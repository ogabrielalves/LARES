import type { Effort } from '@/types/agent';
import { EFFORTS } from '@/utils/labels';
import styles from './EffortPicker.module.css';

type EffortPickerProps = { value: Effort; onChange: (e: Effort) => void };

/** Baixo, Médio, Alto e Máximo, com uma dica do que cada um faz. */
export function EffortPicker({ value, onChange }: EffortPickerProps) {
  const info = EFFORTS.find((e) => e.id === value) ?? EFFORTS[2];
  return (
    <div>
      <div className={styles.efforts} role="radiogroup" aria-label="Esforço">
        {EFFORTS.map((e) => (
          <button
            key={e.id}
            type="button"
            role="radio"
            aria-checked={e.id === value}
            className={`${styles.effort} ${e.id === value ? styles.on : ''}`}
            onClick={() => onChange(e.id)}
          >
            {e.name}
          </button>
        ))}
      </div>
      <p className={styles.hint}>{info.hint}</p>
    </div>
  );
}
