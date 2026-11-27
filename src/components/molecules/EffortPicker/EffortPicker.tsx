import type { Effort } from '@/types/agent';
import { EFFORTS } from '@/utils/labels';
import styles from './EffortPicker.module.css';

type EffortPickerProps = {
  value: Effort;
  onChange: (e: Effort) => void;
  /** Níveis mostrados (padrão: todos). A DeepSeek só diferencia Baixo, Alto e Máximo. */
  levels?: Effort[];
};

/** Níveis de esforço, com uma dica do que cada um faz. */
export function EffortPicker({ value, onChange, levels }: EffortPickerProps) {
  const list = levels ? EFFORTS.filter((e) => levels.includes(e.id)) : EFFORTS;
  const info = list.find((e) => e.id === value) ?? EFFORTS.find((e) => e.id === value) ?? EFFORTS[2];
  return (
    <div>
      <div className={styles.efforts} role="radiogroup" aria-label="Esforço" style={levels ? { gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` } : undefined}>
        {list.map((e) => (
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
