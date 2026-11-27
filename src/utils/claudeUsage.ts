/**
 * Lê o texto do `/usage` do Claude Code (em inglês) e devolve a cota e as dicas.
 *
 *   Current session: 25% used · resets Nov 27, 3:20pm (America/Sao_Paulo)
 *   Current week (all models): 83% used · resets Nov 30, 7am (America/Sao_Paulo)
 *   Last 24h · 443 requests · 9 sessions
 *     66%  Start fresh when you switch tasks · run /clear
 *     Top MCP servers: computer 1%
 */

export type ClaudeLimit = {
  key: string;
  label: string;
  pct: number;
  /** Quando renova (segundos desde 1970), se deu para entender a data. */
  resetsAt: number | null;
  /** Texto original da renovação, para quando a data não for reconhecida. */
  resetsText: string;
};

export type UsageTip = { pct: number | null; text: string };
export type UsageBlock = { label: string; summary: string; tips: UsageTip[] };

export type ClaudeUsage = { limits: ClaudeLimit[]; blocks: UsageBlock[] };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Nov 27, 3:20pm (America/Sao_Paulo)" ou "7am" -> segundos. Usa o fuso do computador. */
export function parseReset(text: string, now = new Date()): number | null {
  const time = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (!time) return null;
  let h = Number(time[1]) % 12;
  if (time[3].toLowerCase() === 'pm') h += 12;
  const min = Number(time[2] ?? 0);
  const date = text.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/);
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(h, min);
  if (date) {
    const m = MONTHS.indexOf(date[1].toLowerCase());
    if (m < 0) return null;
    d.setMonth(m, Number(date[2]));
    // Virada de ano: "Jan 2" visto em dezembro é do ano que vem.
    if (d.getTime() < now.getTime() - 86_400_000) d.setFullYear(d.getFullYear() + 1);
  } else if (d.getTime() < now.getTime()) {
    d.setDate(d.getDate() + 1);
  }
  return Math.round(d.getTime() / 1000);
}

function limitLabel(name: string): string {
  const n = name.trim().toLowerCase();
  if (n === 'session') return 'Sessão atual (5 h)';
  const week = n.match(/^week(?:\s*\((.+)\))?$/);
  if (week) {
    const which = week[1]?.toLowerCase();
    if (!which || which === 'all models') return 'Semana (todos os modelos)';
    return `Semana (${week[1].replace(/\b\w/g, (c) => c.toUpperCase())})`;
  }
  return name.trim();
}

/** Traduz as dicas conhecidas; o resto fica como o Claude Code escreveu. */
export function translateTip(text: string): string {
  return text
    .replace(/Start fresh when you switch tasks/i, 'Comece uma conversa nova ao trocar de tarefa')
    .replace(/run \/clear/i, 'use "Limpar conversa"')
    .replace(/Ask Bash for less/i, 'Peça saídas menores no terminal')
    .replace(/up to ([\d.,]+)k tokens/i, 'até $1 mil tokens')
    .replace(/(\d+) times/i, '$1 vezes')
    .replace(/Top MCP servers:/i, 'MCPs que mais pesam:');
}

function blockLabel(raw: string): { label: string; summary: string } {
  const parts = raw.split('·').map((p) => p.trim());
  const head = parts[0].replace(/^Last\s+24h$/i, 'Últimas 24 h').replace(/^Last\s+(\d+)d$/i, 'Últimos $1 dias');
  const summary = parts
    .slice(1)
    .map((p) => p.replace(/(\d+)\s+requests?/i, '$1 pedidos').replace(/(\d+)\s+sessions?/i, '$1 sessões'))
    .join(' · ');
  return { label: head, summary };
}

export function parseClaudeUsage(text: string, now = new Date()): ClaudeUsage {
  const limits: ClaudeLimit[] = [];
  const blocks: UsageBlock[] = [];
  let block: UsageBlock | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const lim = line.match(/^\s*Current\s+(.+?):\s*(\d+(?:\.\d+)?)%\s*used(?:\s*·\s*resets\s+(.+))?$/i);
    if (lim) {
      const resetsText = (lim[3] ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      limits.push({ key: lim[1].toLowerCase(), label: limitLabel(lim[1]), pct: Number(lim[2]), resetsAt: lim[3] ? parseReset(lim[3], now) : null, resetsText });
      block = null;
      continue;
    }
    const head = line.match(/^\s*(Last\s+\S+\s*·.*)$/i);
    if (head) {
      block = { ...blockLabel(head[1]), tips: [] };
      blocks.push(block);
      continue;
    }
    if (!block || !line.trim()) continue;
    const tip = line.match(/^\s*(\d+)%\s+(.+)$/);
    if (tip) block.tips.push({ pct: Number(tip[1]), text: translateTip(tip[2].trim()) });
    else block.tips.push({ pct: null, text: translateTip(line.trim()) });
  }
  return { limits, blocks };
}
