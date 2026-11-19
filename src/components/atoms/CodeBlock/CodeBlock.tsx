import { CopyButton } from '@/components/molecules/CopyButton';
import styles from './CodeBlock.module.css';

type CodeBlockProps = { code: string; maxHeight?: number };

export function CodeBlock({ code, maxHeight }: CodeBlockProps) {
  return (
    <div className={styles.wrap}>
      <pre className={`${styles.pre} selectable`} style={maxHeight ? { maxHeight } : undefined}>
        {code}
      </pre>
      <CopyButton text={code} label="código" className={styles.copy} />
    </div>
  );
}
