import { useEffect, useRef, type ReactNode } from 'react';
import styles from './ModalLayout.module.css';

/** Janelas abertas, da mais antiga para a de cima: o Esc é só da última. */
const stack: symbol[] = [];

type ModalLayoutProps = {
  titleId: string;
  maxWidth: number;
  radius?: number;
  role?: 'dialog' | 'alertdialog';
  onClose: () => void;
  children: ReactNode;
};

/** Fundo escurecido + caixa central. Fecha com Esc ou clique fora. */
export function ModalLayout({ titleId, maxWidth, radius = 20, role = 'dialog', onClose, children }: ModalLayoutProps) {
  const me = useRef(Symbol('modal'));
  useEffect(() => {
    const key = me.current;
    stack.push(key);
    return () => {
      stack.splice(stack.indexOf(key), 1);
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === me.current) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role={role} aria-modal="true" aria-labelledby={titleId} className={styles.dialog} style={{ maxWidth, borderRadius: radius }}>
        {children}
      </div>
    </div>
  );
}
