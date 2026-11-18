import type { ReactNode } from 'react';
import { AppHeader } from '@/components/organisms/AppHeader';
import styles from './WindowLayout.module.css';

type WindowLayoutProps = {
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  children: ReactNode;
  /** Quando false, o conteúdo não rola sozinho (a página cuida do próprio scroll). */
  scroll?: boolean;
};

/** Janela inteira: barra de título + conteúdo. */
export function WindowLayout({ headerLeft, headerRight, children, scroll = true }: WindowLayoutProps) {
  return (
    <div className={styles.window}>
      <AppHeader left={headerLeft} right={headerRight} />
      <div className={`${styles.content} ${scroll ? styles.scroll : ''}`}>{children}</div>
    </div>
  );
}
