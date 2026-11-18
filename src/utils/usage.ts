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

/** "reinicia em 5h", "reinicia em 40 min" ou "reinicia segunda". */
export function resetLabel(resetsAtSec: number, now = Date.now()): string {
  const ms = resetsAtSec * 1000 - now;
  if (ms <= 0) return 'reiniciando';
  const min = Math.round(ms / 60000);
  if (min < 60) return `reinicia em ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `reinicia em ${h}h`;
  const day = new Date(resetsAtSec * 1000).toLocaleDateString('pt-BR', { weekday: 'long' }).split('-')[0];
  return `reinicia ${day}`;
}
