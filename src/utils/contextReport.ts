/**
 * Lê a saída do `/context` do Claude Code (markdown) e devolve números prontos para desenhar.
 * Formato: "**Tokens:** 11.3k / 1m (1%)", e seções "### Título" com uma tabela cada.
 */

export type ContextCategory = {
  key: string;
  label: string;
  tokens: number;
  pct: number;
  /** Espaço livre e reserva não são "uso"; "sob demanda" só entra no contexto quando o agente usa. */
  kind: 'used' | 'free' | 'reserve' | 'deferred';
};

export type ContextItem = { name: string; detail: string; tokens: number; title?: string };
export type ContextSection = { key: string; title: string; items: ContextItem[]; tokens: number };

export type ContextBreakdown = {
  model: string;
  used: number;
  total: number;
  pct: number;
  categories: ContextCategory[];
  sections: ContextSection[];
};

/** "11.3k" -> 11300, "1m" -> 1000000, "~100" -> 100. */
export function parseTokens(s: string): number {
  const m = s.replace(/[~,\s]/g, '').match(/^([\d.]+)([kKmM]?)/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const mult = m[2].toLowerCase() === 'k' ? 1_000 : m[2].toLowerCase() === 'm' ? 1_000_000 : 1;
  return Math.round(n * mult);
}

const CATEGORY_NAMES: Record<string, string> = {
  'system prompt': 'Prompt do sistema',
  'system tools': 'Ferramentas do sistema',
  'system tools (deferred)': 'Ferramentas sob demanda',
  'mcp tools': 'Ferramentas MCP',
  'mcp tools (deferred)': 'MCP sob demanda',
  'custom agents': 'Agentes personalizados',
  'memory files': 'Arquivos de memória',
  skills: 'Skills',
  messages: 'Mensagens',
  'free space': 'Espaço livre',
  'autocompact buffer': 'Reserva do autocompact',
};

const SECTION_NAMES: Record<string, string> = {
  'memory files': 'Arquivos de memória',
  skills: 'Skills',
  'mcp tools': 'Ferramentas MCP',
  'custom agents': 'Agentes personalizados',
  'system tools': 'Ferramentas do sistema',
};

const SOURCE_NAMES: Record<string, string> = {
  'built-in': 'Nativa',
  'claude.ai sync': 'Da sua conta',
  automem: 'Memória automática',
  project: 'Projeto',
  user: 'Usuário',
};

const translate = (map: Record<string, string>, s: string) => map[s.trim().toLowerCase()] ?? s.trim();

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());
}

/** Tabelas do markdown: título da seção -> linhas (sem cabeçalho nem separador). */
function tables(md: string): { title: string; header: string[]; rows: string[][] }[] {
  const out: { title: string; header: string[]; rows: string[][] }[] = [];
  let title = '';
  let cur: { title: string; header: string[]; rows: string[][] } | null = null;
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    const h = line.match(/^#{2,4}\s+(.*)$/);
    if (h) {
      title = h[1].trim();
      cur = null;
      continue;
    }
    if (!line.startsWith('|')) {
      cur = null;
      continue;
    }
    if (/^\|[\s:-]+(\|[\s:-]+)*\|?$/.test(line)) continue; // separador |---|
    if (!cur) {
      cur = { title, header: cells(line), rows: [] };
      out.push(cur);
    } else cur.rows.push(cells(line));
  }
  return out;
}

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export function parseContextReport(md: string): ContextBreakdown | null {
  const tok = md.match(/\*\*Tokens:\*\*\s*([\d.,]+[kKmM]?)\s*\/\s*([\d.,]+[kKmM]?)\s*\((\d+(?:\.\d+)?)%\)/);
  const model = md.match(/\*\*Model:\*\*\s*(.+?)\s*$/m)?.[1] ?? '';
  const all = tables(md);
  const cat = all.find((t) => /categor/i.test(t.title));
  if (!tok || !cat) return null;

  const categories: ContextCategory[] = cat.rows
    .filter((r) => r.length >= 2)
    .map((r) => {
      const key = r[0].toLowerCase();
      return {
        key,
        label: translate(CATEGORY_NAMES, r[0]),
        tokens: parseTokens(r[1]),
        pct: parseFloat(r[2] ?? '0') || 0,
        kind: key === 'free space' ? 'free' : key === 'autocompact buffer' ? 'reserve' : key.includes('(deferred)') ? 'deferred' : 'used',
      };
    });

  const sections: ContextSection[] = all
    .filter((t) => t !== cat && t.rows.length > 0)
    .map((t) => {
      const tokCol = t.header.findIndex((h) => /tokens/i.test(h));
      const isMemory = /memory/i.test(t.title);
      const items = t.rows.map((r) => {
        const tokens = parseTokens(r[tokCol >= 0 ? tokCol : r.length - 1] ?? '');
        const rest = r.filter((_, i) => i !== tokCol);
        if (isMemory) {
          // Tipo | Caminho | Tokens: mostra o nome do arquivo e guarda o caminho inteiro na dica.
          const path = rest[1] ?? rest[0] ?? '';
          return { name: baseName(path), detail: translate(SOURCE_NAMES, rest[0] ?? ''), tokens, title: path };
        }
        return { name: rest[0] ?? '', detail: rest.slice(1).map((d) => translate(SOURCE_NAMES, d)).join(' · '), tokens };
      });
      items.sort((a, b) => b.tokens - a.tokens);
      return { key: t.title.toLowerCase(), title: translate(SECTION_NAMES, t.title), items, tokens: items.reduce((n, i) => n + i.tokens, 0) };
    });

  return {
    model,
    used: parseTokens(tok[1]),
    total: parseTokens(tok[2]),
    pct: parseFloat(tok[3]),
    categories,
    sections,
  };
}
