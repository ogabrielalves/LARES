import type { Engine, PermissionMode } from '@/types/agent';
import { modesFor } from '@/utils/labels';
import styles from './ModePicker.module.css';

type ModePickerProps = {
  value: PermissionMode;
  engine: Engine | null;
  onChange: (m: PermissionMode) => void;
  disabled?: boolean;
};

export function ModePicker({ value, engine, onChange, disabled }: ModePickerProps) {
  return (
    <div role="radiogroup" aria-label="Modo" className={styles.grid}>
      {modesFor(engine).map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={m.id === value} disabled={disabled} className={`${styles.card} ${m.id === value ? styles.cardOn : ''}`} onClick={() => onChange(m.id)}>
          <span className={styles.glyph} aria-hidden="true">{m.glyph}</span>
          <span className={styles.text}>
            <span className={styles.name}>{m.label}</span>
            <span className={styles.desc}>{m.desc}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
