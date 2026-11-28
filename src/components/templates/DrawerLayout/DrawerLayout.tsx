import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './DrawerLayout.module.css';

const OUT_MS = 260;

type DrawerLayoutProps = {
  titleId: string;
  width?: number;
  /** Chamado depois da animação de saída. */
  onClose: () => void;
  /** Com uma janela aberta por cima, o Esc é dela (não fecha a gaveta). */
  escDisabled?: boolean;
  children: (close: () => void) => ReactNode;
};

/** Gaveta que entra pela direita, com o fundo escurecido. Fecha com Esc ou clique fora. */
export function DrawerLayout({ titleId, width = 400, onClose, escDisabled = false, children }: DrawerLayoutProps) {
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const close = useCallback(() => {
    if (timer.current !== undefined) return;
    setLeaving(true);
    timer.current = window.setTimeout(onClose, OUT_MS);
  }, [onClose]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (escDisabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, escDisabled]);

  return (
    <div className={`${styles.root} ${leaving ? styles.leaving : ''}`}>
      <button type="button" className={styles.scrim} aria-label="Fechar" tabIndex={-1} onClick={close} />
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.drawer} style={{ maxWidth: width }}>
        {children(close)}
      </div>
    </div>
  );
}
