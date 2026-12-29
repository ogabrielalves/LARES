import styles from './FolderGlyph.module.css';

/** Pasta cheia em duas camadas. A frente inclina quando aberta. `star`: pasta de agentes; `plus`: nova pasta. */
export function FolderGlyph({ size = 16, open = false, mark = 'star' }: { size?: number; open?: boolean; mark?: 'star' | 'plus' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={styles.svg}>
      <path
        d="M2.5 7.3C2.5 5.9 3.6 4.8 5 4.8h3.3c.5 0 1 .2 1.3.6l1 1.2c.2.3.5.4.9.4h6.5c1.4 0 2.5 1.1 2.5 2.5v8.5c0 1.4-1.1 2.5-2.5 2.5H5c-1.4 0-2.5-1.1-2.5-2.5z"
        fill="currentColor"
        fillOpacity=".42"
      />
      <g className={`${styles.front} ${open ? styles.open : ''}`}>
        <path d="M2.5 11.6c0-1.3 1.1-2.4 2.5-2.4h14c1.4 0 2.5 1.1 2.5 2.4v6.2c0 1.4-1.1 2.5-2.5 2.5H5c-1.4 0-2.5-1.1-2.5-2.5z" fill="currentColor" />
        <path d="M4.8 11.5h14.4" className={styles.shine} />
        {mark === 'plus' ? (
          <path d="M12 12.6v4.4M9.8 14.8h4.4" className={styles.plus} />
        ) : (
          <path d="M12 12.2l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z" className={styles.star} />
        )}
      </g>
    </svg>
  );
}
