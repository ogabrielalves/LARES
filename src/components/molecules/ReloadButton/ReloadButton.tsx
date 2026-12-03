import { useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import styles from './ReloadButton.module.css';

type ReloadButtonProps = { onClick: () => void; disabled?: boolean; className?: string };

/** Botão pequeno que reenvia a mensagem (recarregar). */
export function ReloadButton({ onClick, disabled, className }: ReloadButtonProps) {
  const [spin, setSpin] = useState(false);
  return (
    <button
      type="button"
      className={`${styles.btn} ${className ?? ''}`}
      aria-label="Reenviar mensagem"
      title="Reenviar mensagem"
      disabled={disabled}
      onClick={() => {
        setSpin(true);
        onClick();
      }}
      onAnimationEnd={() => setSpin(false)}
    >
      <span className={spin ? styles.spin : undefined} style={{ display: 'inline-flex' }}>
        <Icon name="replay" size={15} />
      </span>
    </button>
  );
}
