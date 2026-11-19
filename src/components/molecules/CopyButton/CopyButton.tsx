import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { copyText } from '@/utils/clipboard';
import styles from './CopyButton.module.css';

type CopyButtonProps = {
  text: string;
  className?: string;
};

/** Botão pequeno que copia `text` e mostra um "check" por um instante. */
export function CopyButton({ text, className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    if (!(await copyText(text))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      className={`${styles.btn} ${copied ? styles.done : ''} ${className ?? ''}`}
      aria-label={copied ? 'Mensagem copiada' : 'Copiar mensagem'}
      title={copied ? 'Copiado!' : 'Copiar'}
      onClick={() => void copy()}
    >
      <Icon name={copied ? 'check' : 'copy'} size={15} strokeWidth={copied ? 2.6 : 2} />
    </button>
  );
}
