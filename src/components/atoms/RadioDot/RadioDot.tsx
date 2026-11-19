import { Icon } from '@/components/atoms/Icon';
import styles from './RadioDot.module.css';

type RadioDotProps = { checked: boolean; size?: number };

/** Bolinha de seleção (só visual: quem clica é o botão em volta). */
export function RadioDot({ checked, size = 20 }: RadioDotProps) {
  return (
    <span className={`${styles.dot} ${checked ? styles.on : ''}`} style={{ width: size, height: size }} aria-hidden="true">
      {checked && <Icon name="check" size={Math.round(size * 0.55)} strokeWidth={3.5} />}
    </span>
  );
}
