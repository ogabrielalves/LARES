import type { ReactNode } from 'react';
import styles from './Pill.module.css';

type PillProps = { children: ReactNode; tone?: 'agent' | 'danger' | 'neutral' };

/** Cápsula de status. O tom "agent" usa as cores do Claude (data-hue em um ancestral). */
export function Pill({ children, tone = 'agent' }: PillProps) {
  return <span className={`${styles.pill} ${styles[tone]}`}>{children}</span>;
}
