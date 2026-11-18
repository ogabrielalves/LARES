import type { SelectHTMLAttributes } from 'react';
import styles from './Select.module.css';

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

export function Select({ label, className, children, ...rest }: SelectProps) {
  return (
    <select aria-label={label} className={`${styles.select} ${className ?? ''}`} {...rest}>
      {children}
    </select>
  );
}
