import { Icon, type IconName } from '@/components/atoms/Icon';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import type { ChatItem } from '@/types/agent';
import { isShellTool, summarizeTool, toolName } from '@/utils/labels';
import styles from './ToolRow.module.css';

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

function iconFor(name: string): IconName {
  if (isShellTool(name)) return 'terminal';
  if (name === 'Write' || name === 'Edit' || name === 'NotebookEdit') return 'pencil';
  if (name === 'Read') return 'file';
  if (name === 'Glob' || name === 'Grep') return 'search';
  if (name === 'WebFetch' || name === 'WebSearch') return 'globe';
  return 'terminal';
}

/** Uma chamada de ferramenta no chat; o resultado abre ao clicar. */
export function ToolRow({ item }: { item: ToolItem }) {
  const summary = summarizeTool(item.name, item.input);
  const running = item.result === undefined;
  return (
    <details className={styles.row}>
      <summary className={styles.summary}>
        <Icon name={iconFor(item.name)} size={14} />
        <span className={styles.kind}>{toolName(item.name)}</span>
        <span className={`${styles.text} selectable`}>{summary}</span>
        {running ? <span className={styles.state}>rodando…</span> : item.isError ? <span className={styles.err}>erro</span> : <Icon name="check" size={14} />}
        <Icon name="chevron" size={13} style={{ marginLeft: 'auto' }} />
      </summary>
      {item.result !== undefined && (
        <div className={styles.result}>
          <CodeBlock code={item.result || '(sem saída)'} maxHeight={220} />
        </div>
      )}
    </details>
  );
}
