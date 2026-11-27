import { Fragment, type ReactNode } from 'react';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import styles from './Markdown.module.css';

/** Renderizador mínimo de markdown: parágrafos, listas, títulos, tabelas, **negrito**, `código` e blocos ```. */

function inline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

type Align = 'left' | 'center' | 'right';

type Node =
  | { t: 'code'; code: string }
  | { t: 'table'; head: string[]; align: Align[]; rows: string[][] }
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'ul' | 'ol'; items: string[] };

/** Linha separadora de tabela: | --- | :---: | ---: | */
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** Separa as células de uma linha de tabela (respeita "\\|" dentro do texto). */
function cells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

const isTableStart = (lines: string[], i: number) => lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-');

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
    } else if (isTableStart(lines, i)) {
      const head = cells(line);
      const align = cells(lines[i + 1]).map((c): Align => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'));
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        const r = cells(lines[i++]);
        // Completa ou corta para ter o mesmo número de colunas do cabeçalho.
        rows.push(head.map((_, k) => r[k] ?? ''));
      }
      nodes.push({ t: 'table', head, align, rows });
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
      while (i < lines.length && lines[i].trim() !== '' && !/^(```|#{1,6}\s|\s*[-*]\s+|\s*\d+[.)]\s+)/.test(lines[i]) && !isTableStart(lines, i)) buf.push(lines[i++]);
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
          case 'table':
            return (
              <div key={i} className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {n.head.map((h, j) => (
                        <th key={j} style={{ textAlign: n.align[j] ?? 'left' }}>
                          {inline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {n.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => (
                          <td key={k} style={{ textAlign: n.align[k] ?? 'left' }}>
                            {inline(c)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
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
