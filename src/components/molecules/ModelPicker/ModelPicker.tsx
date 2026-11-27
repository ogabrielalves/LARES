import { MODELS } from '@/utils/labels';
import styles from './ModelPicker.module.css';

type ModelOption<T extends string> = { id: T; name: string; desc: string };

type ModelPickerProps<T extends string> = {
  value: T;
  onChange: (m: T) => void;
  /** Modelos mostrados (padrão: Opus, Sonnet e Haiku do Claude). */
  options?: ModelOption<T>[];
};

/** Um cartão por modelo, com nome e descrição. */
export function ModelPicker<T extends string>({ value, onChange, options }: ModelPickerProps<T>) {
  const list = options ?? (MODELS as unknown as ModelOption<T>[]);
  return (
    <div className={styles.models} role="radiogroup" aria-label="Modelo" style={list.length === 2 ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } : undefined}>
      {list.map((m) => (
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
