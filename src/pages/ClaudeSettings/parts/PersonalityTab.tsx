import type { ChangeEvent } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import type { Personality } from '@/types/agent';
import styles from '../ClaudeSettingsPage.module.css';

type PersonalityTabProps = {
  personality: Personality | null;
  error: string;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
};

/** Aba Personalidade: o arquivo .md que diz como este Claude pensa, fala e trabalha. */
export function PersonalityTab({ personality, error, onFile, onRemove }: PersonalityTabProps) {
  return (
    <div className={styles.panel}>
      <p className={styles.note}>Um arquivo .md que define o jeito de pensar, falar e trabalhar deste Claude.</p>
      {personality ? (
        <div className={styles.persRow}>
          <span className={styles.md}>MD</span>
          <span className={styles.persName}>{personality.name}</span>
          <label className={styles.swap}>
            Trocar
            <input type="file" accept=".md,.markdown,text/markdown" onChange={onFile} aria-label="Trocar arquivo de personalidade" className={styles.hiddenInput} />
          </label>
          <IconButton label="Remover personalidade" tone="danger" size={34} onClick={onRemove}>
            <Icon name="trash" size={16} />
          </IconButton>
        </div>
      ) : (
        <label className={styles.drop}>
          <Icon name="fileUp" size={24} strokeWidth={1.8} />
          <span className={styles.dropTitle}>Subir arquivo de personalidade</span>
          <span className={styles.dropSub}>Só arquivos .md</span>
          <input type="file" accept=".md,.markdown,text/markdown" onChange={onFile} aria-label="Subir arquivo de personalidade" className={styles.hiddenInput} />
        </label>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
