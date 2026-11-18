import { Fragment, type ReactNode } from 'react';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import styles from './Markdown.module.css';

/** Renderizador mínimo de markdown: parágrafos, listas, títulos, **negrito**, `código` e blocos ```. */

function inline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

type Node =
  | { t: 'code'; code: string }
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'ul' | 'ol'; items: string[] };

function parse(src: string): Node[] {
  const nodes: Node[] = [];
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) buf.push(lines[i++]);
      i++;
      nodes.push({ t: 'code', code: buf.join('\n') });
    } else if (/^#{1,6}\s/.test(line)) {
      nodes.push({ t: 'h', text: line.replace(/^#{1,6}\s+/, '') });
      i++;
    } else if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ''));
      nodes.push({ t: 'ul', items });
    } else if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      nodes.push({ t: 'ol', items });
    } else if (line.trim() === '') {
      i++;
    } else {
      const buf: string[] = [];
      while (i < lines.length && lines[i].trim() !== '' && !/^(```|#{1,6}\s|\s*[-*]\s+|\s*\d+[.)]\s+)/.test(lines[i])) buf.push(lines[i++]);
      nodes.push({ t: 'p', text: buf.join('\n') });
    }
  }
  return nodes;
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className={`${styles.md} selectable`}>
      {parse(text).map((n, i) => {
        switch (n.t) {
          case 'code':
            return <CodeBlock key={i} code={n.code} />;
          case 'h':
            return <p key={i} className={styles.h}>{inline(n.text)}</p>;
          case 'ul':
            return <ul key={i}>{n.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>;
          case 'ol':
            return <ol key={i}>{n.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ol>;
          default:
            return <p key={i}>{inline(n.text)}</p>;
        }
      })}
    </div>
  );
}
