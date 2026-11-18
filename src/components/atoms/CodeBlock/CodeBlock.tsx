import styles from './CodeBlock.module.css';

type CodeBlockProps = { code: string; maxHeight?: number };

export function CodeBlock({ code, maxHeight }: CodeBlockProps) {
  return (
    <pre className={`${styles.pre} selectable`} style={maxHeight ? { maxHeight } : undefined}>
      {code}
    </pre>
  );
}
