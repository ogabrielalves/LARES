import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './IconButton.module.css';

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
  tone?: 'default' | 'danger' | 'muted';
  bordered?: boolean;
  size?: number;
};

export function IconButton({
  label,
  children,
  tone = 'default',
  bordered = false,
  size = 38,
  type = 'button',
  className,
  style,
  ...rest
}: IconButtonProps) {
  const cls = [styles.btn, styles[tone], bordered ? styles.bordered : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cls}
      style={{ width: size, height: size, ...style }}
      {...rest}
    >
      {children}
    </button>
  );
}
