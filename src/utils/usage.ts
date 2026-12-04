/** Verde até 60%, âmbar até 85%, vermelho acima. */
export function quotaColor(pct: number): string {
  return pct >= 85 ? '#D93A3F' : pct >= 60 ? '#E8A325' : '#4DB65E';
}

export function contextColor(pct: number): string {
  return pct >= 85 ? '#D93A3F' : pct >= 60 ? '#E8A325' : '#4C8EEA';
}

export const toPct = (fraction: number) => Math.max(0, Math.min(100, Math.round(fraction * 100)));

/** 412800 -> "413 mil"; 1000000 -> "1M". */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)} mil`;
  return String(n);
}
