import type { ModelId } from '@/types/agent';
import { MODELS } from '@/utils/labels';
import styles from './ModelPicker.module.css';

type ModelPickerProps = { value: ModelId; onChange: (m: ModelId) => void };

/** Três cartões: Opus, Sonnet e Haiku. */
export function ModelPicker({ value, onChange }: ModelPickerProps) {
  return (
    <div className={styles.models} role="radiogroup" aria-label="Modelo">
      {MODELS.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={m.id === value}
          className={`${styles.model} ${m.id === value ? styles.on : ''}`}
          onClick={() => onChange(m.id)}
        >
          <span className={styles.name}>{m.name}</span>
          <span className={styles.desc}>{m.desc}</span>
        </button>
      ))}
    </div>
  );
}
