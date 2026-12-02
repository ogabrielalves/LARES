import { useEffect, useState } from 'react';
import { windowControls } from '@/services/agents';
import styles from './TrafficLights.module.css';
import { useT } from '@/i18n';

function useWindowFocused() {
  const [focused, setFocused] = useState(true);
  useEffect(() => {
    const on = () => setFocused(true);
    const off = () => setFocused(false);
    window.addEventListener('focus', on);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('focus', on);
      window.removeEventListener('blur', off);
    };
  }, []);
  return focused;
}

/** Botões fechar / minimizar / tela cheia no estilo macOS (funcionam de verdade). */
export function TrafficLights() {
  const t = useT();
  const focused = useWindowFocused();
  return (
    <div className={`${styles.group} ${focused ? '' : styles.inactive}`}>
      <button type="button" aria-label={t('window.close')} className={`${styles.light} ${styles.close}`} onClick={() => void windowControls.close()}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5" /></svg>
      </button>
      <button type="button" aria-label={t('window.minimize')} className={`${styles.light} ${styles.min}`} onClick={() => void windowControls.minimize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6h6" /></svg>
      </button>
      <button type="button" aria-label={t('window.fullscreen')} className={`${styles.light} ${styles.max}`} onClick={() => void windowControls.toggleMaximize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 8.5V4.2l4.3 4.3zM8.5 3.5v4.3L4.2 3.5z" /></svg>
      </button>
    </div>
  );
}
