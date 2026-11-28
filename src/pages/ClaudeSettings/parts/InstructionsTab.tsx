import type { ChangeEvent } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import type { Instructions } from '@/types/agent';
import styles from '../ClaudeSettingsPage.module.css';

type InstructionsTabProps = {
  instructions: Instructions | null;
  error: string;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
};

/** Seção Instruções: o arquivo .md com as regras fixas deste agente, como um AGENTS.md. */
export function InstructionsTab({ instructions, error, onFile, onRemove }: InstructionsTabProps) {
  return (
    <div className={styles.panel}>
      <p className={styles.note}>Um arquivo .md com as regras fixas deste agente, como um AGENTS.md: "sempre responda curto", "rode os testes antes de entregar". Vale para toda conversa.</p>
      {instructions ? (
        <div className={styles.instrRow}>
          <span className={styles.md}>MD</span>
          <span className={styles.instrName}>{instructions.name}</span>
          <label className={styles.swap}>
            Trocar
            <input type="file" accept=".md,.markdown,text/markdown" onChange={onFile} aria-label="Trocar arquivo de instruções" className={styles.hiddenInput} />
          </label>
          <IconButton label="Remover instruções" tone="danger" size={34} onClick={onRemove}>
            <Icon name="trash" size={16} />
          </IconButton>
        </div>
      ) : (
        <label className={styles.drop}>
          <Icon name="fileUp" size={24} strokeWidth={1.8} />
          <span className={styles.dropTitle}>Subir arquivo de instruções</span>
          <span className={styles.dropSub}>Só arquivos .md</span>
          <input type="file" accept=".md,.markdown,text/markdown" onChange={onFile} aria-label="Subir arquivo de instruções" className={styles.hiddenInput} />
        </label>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
