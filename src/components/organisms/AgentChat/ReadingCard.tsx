import { useState } from 'react';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import { Icon } from '@/components/atoms/Icon';
import type { ChatItem } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { parseReading, readerModelName } from '@/utils/reader';
import styles from './ReadingCard.module.css';

const SHOWN = 4;
const count = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} mil` : String(n));

/** Cartão "Leitura": o que o modelo de leitura leu e o resumo que foi ao cérebro. */
export function ReadingCard({ tool, running }: { tool: Extract<ChatItem, { kind: 'tool' }>; running: boolean }) {
  const [open, setOpen] = useState(false);
  const files = Array.isArray(tool.input.arquivos) ? tool.input.arquivos.map(String) : [];
  const reading = tool.result !== undefined && !tool.isError ? parseReading(tool.result) : null;
  const n = `${files.length} ${files.length === 1 ? 'arquivo' : 'arquivos'}`;

  return (
    <section className={styles.card} aria-label="Leitura">
      <div className={styles.head}>
        <span className={styles.kicker}>Leitura</span>
        {reading && <span className={styles.model}>{readerModelName(reading.model)}</span>}
        <span className={styles.state}>
          {reading ? (
            <>
              <Icon name="check" size={14} strokeWidth={2.8} />
              {reading.seconds} s
            </>
          ) : tool.isError ? 'Falhou' : running ? 'Lendo…' : 'Sem resposta'}
        </span>
      </div>
      <div className={styles.body}>
        <div className={styles.line}>
          {reading ? (
            <>
              Leu <strong>{n}</strong> e passou um resumo ao cérebro.{' '}
              <span className={styles.muted}>Cerca de {count(reading.before)} tokens viraram {count(reading.after)}.</span>
            </>
          ) : tool.isError ? (
            <span className={styles.muted}>{tool.result}</span>
          ) : (
            <>Lendo <strong>{n}</strong></>
          )}
        </div>
        <div className={styles.files}>
          {files.slice(0, SHOWN).map((f) => (
            <span key={f} className={styles.file} title={f}>{fileBaseName(f)}</span>
          ))}
          {files.length > SHOWN && <span className={styles.more}>+{files.length - SHOWN}</span>}
        </div>
        {reading && (
          <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="chevron" size={13} strokeWidth={2.6} />
            {open ? 'Esconder o resumo enviado' : 'Ver o resumo enviado ao cérebro'}
          </button>
        )}
        {reading && open && <CodeBlock code={reading.summary} maxHeight={260} />}
      </div>
    </section>
  );
}
