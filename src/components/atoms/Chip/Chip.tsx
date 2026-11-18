import type { ButtonHTMLAttributes } from 'react';
import styles from './Chip.module.css';

type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  selected: boolean;
  onSelect: () => void;
};

/** Botão em formato de cápsula que liga/desliga (alvo do envio, acessórios…). */
export function Chip({ selected, onSelect, children, className, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`${styles.chip} ${selected ? styles.on : ''} ${className ?? ''}`}
      {...rest}
    >
      {children}
    </button>
  );
}
