import { invoke } from '@tauri-apps/api/core';

export type LogEntry = { time: string; pid: number; level: string; source: string; message: string };

export const logsRead = (limit = 2000) => invoke<LogEntry[]>('logs_read', { limit });
export const logsSize = () => invoke<number>('logs_size');
export const logsClear = () => invoke<void>('logs_clear');
export const logsOpen = () => invoke<void>('logs_open');

export const logError = (source: string, message: string) => {
  invoke('log_error', { source, message }).catch(() => undefined);
};

const describe = (e: unknown): string => {
  if (e instanceof Error) return `${e.name}: ${e.message}${e.stack ? `\n${e.stack.split('\n').slice(1, 6).join('\n')}` : ''}`;
  if (typeof e === 'string') return e;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
};

let installed = false;

export function installErrorLogging(windowLabel: string) {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (ev) => {
    logError(windowLabel, ev.error ? describe(ev.error) : `${ev.message} (${ev.filename}:${ev.lineno})`);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const r = ev.reason as { kind?: unknown } | undefined;
    if (r && typeof r === 'object' && typeof r.kind === 'string') return;
    logError(windowLabel, `promessa rejeitada: ${describe(ev.reason)}`);
  });
}
