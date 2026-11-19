import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { copyText } from '@/utils/clipboard';
import styles from './CopyButton.module.css';

type CopyButtonProps = {
  text: string;
  className?: string;
  /** O que está sendo copiado, usado nos textos de acessibilidade. */
  label?: string;
};

/** Botão pequeno que copia `text` e mostra um "check" por um instante. */
export function CopyButton({ text, className, label = 'mensagem' }: CopyButtonProps) {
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
      aria-label={copied ? `Copiado: ${label}` : `Copiar ${label}`}
      title={copied ? 'Copiado!' : 'Copiar'}
      onClick={() => void copy()}
    >
      <Icon name={copied ? 'check' : 'copy'} size={15} strokeWidth={copied ? 2.6 : 2} />
    </button>
  );
}
