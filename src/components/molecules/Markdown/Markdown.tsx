import { Fragment, memo, useMemo, type ReactNode } from 'react';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import { openLink } from '@/services/links';
import styles from './Markdown.module.css';

/** Renderizador mínimo de markdown: parágrafos, listas, títulos, tabelas, **negrito**, `código`, links e blocos ```. */

/** Links: [texto](url), <url> ou endereços soltos http(s)://… / www.… */
const LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|<(https?:\/\/[^\s>]+)>|((?:https?:\/\/|www\.)[^\s<>"'`]+)/gi;

/** Tira do fim do link a pontuação que costuma ser da frase, não do endereço. */
function trimUrl(raw: string): [string, string] {
  let url = raw;
  while (/[.,;:!?'"*_]$/.test(url) || (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0))) url = url.slice(0, -1);
  return [url, raw.slice(url.length)];
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  const url = /^www\./i.test(href) ? `https://${href}` : href;
  return (
    <a
      href={url}
      className={styles.link}
      title={url}
      onClick={(e) => {
        e.preventDefault();
        void openLink(url).catch(() => {});
      }}
    >
      {children}
    </a>
  );
}

function linkify(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(LINK)) {
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    if (m[1] !== undefined) {
      out.push(<Link key={`${key}-${n++}`} href={m[2]}>{m[1]}</Link>);
    } else if (m[3] !== undefined) {
      out.push(<Link key={`${key}-${n++}`} href={m[3]}>{m[3]}</Link>);
    } else {
      const [url, rest] = trimUrl(m[4]);
      out.push(<Link key={`${key}-${n++}`} href={url}>{url}</Link>);
      if (rest) out.push(rest);
    }
    last = start + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function inline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{linkify(p.slice(2, -2), String(i))}</strong>;
    return <Fragment key={i}>{linkify(p, String(i))}</Fragment>;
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

export type TextPart = { t: 'text'; text: string } | { t: 'code'; code: string; lang: string };

/**
 * Separa os blocos ``` do resto da resposta: no chat o código vai num cartão próprio, fora das bolhas.
 * Um bloco ainda aberto (resposta chegando) vai até o fim.
 */
export function splitCode(src: string): TextPart[] {
  const parts: TextPart[] = [];
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join('\n').trim();
    if (text) parts.push({ t: 'text', text });
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const open = /^\s*```(.*)$/.exec(lines[i]);
    if (!open) {
      buf.push(lines[i]);
      continue;
    }
    flush();
    const code: string[] = [];
    i++;
    while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
    parts.push({ t: 'code', code: code.join('\n'), lang: open[1].trim().split(/\s+/)[0] ?? '' });
  }
  flush();
  return parts;
}

/** Só refaz quando o texto muda (as bolhas antigas não são recalculadas a cada pedaço da resposta nova). */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const nodes = useMemo(() => parse(text), [text]);
  return (
    <div className={`${styles.md} selectable`}>
      {nodes.map((n, i) => {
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
});
