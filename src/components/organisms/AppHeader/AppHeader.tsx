import type { ReactNode } from 'react';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import styles from './AppHeader.module.css';

type AppHeaderProps = {
  /** Conteúdo à esquerda, depois dos botões da janela (título, voltar…). */
  left?: ReactNode;
  /** Ações à direita. */
  right?: ReactNode;
};

/** Barra de título estilo macOS. A faixa vazia arrasta a janela. */
export function AppHeader({ left, right }: AppHeaderProps) {
  return (
    <header className={styles.header} data-tauri-drag-region>
      <TrafficLights />
      <div className={styles.left}>{left}</div>
      <div className={styles.spacer} data-tauri-drag-region />
      <div className={styles.right}>{right}</div>
    </header>
  );
}
