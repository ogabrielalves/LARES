import type { Agent } from '@/types/agent';

/** Campos do agente que vão para o disco; o resto (status, pedido pendente...) só vale com o app aberto. */
const SAVED = [
  'id',
  'createdAt',
  'config',
  'items',
  'task',
  'lastText',
  'instructions',
  'contextUsed',
  'contextWindow',
  'totalTokens',
  'costUsd',
  'voice',
  'sessionId',
  'handoff',
] as const;

type SavedFields = Pick<Agent, (typeof SAVED)[number]>;

export type SavedAgent = SavedFields & {
  version: 1;
  /** Quantas mensagens você já tinha visto. */
  seen: number;
};

export const toSaved = (a: Agent, seen: number): SavedAgent => ({
  ...(Object.fromEntries(SAVED.map((k) => [k, a[k]])) as SavedFields),
  version: 1,
  seen,
});

/** O que decide se vale a pena gravar de novo (compare item a item, por referência). */
export const savedParts = (a: Agent, seen: number): unknown[] => [...SAVED.map((k) => a[k]), seen];

export const isSaved = (v: SavedAgent | null | undefined): v is SavedAgent =>
  v?.version === 1 && typeof v.id === 'string' && typeof v.config?.name === 'string' && Array.isArray(v.items);

/** Reconstrói o agente a partir do disco, parado e sem nada pendente. */
export const fromSaved = (base: Agent, { version: _version, seen: _seen, ...saved }: SavedAgent): Agent => {
  // Versões antigas guardavam as instruções no campo "personality".
  const { personality: legacy, ...rest } = saved as SavedFields & { personality?: Agent['instructions'] };
  // Fila e /btw só valem com o app aberto: o que ficou pendente vira "não respondida".
  const items = rest.items.map((it) =>
    it.kind === 'user' && it.queued ? { ...it, queued: false } : it.kind === 'btw' && it.state === 'pending' ? { ...it, state: 'error' as const, a: 'O app foi fechado antes da resposta.' } : it,
  );
  const lastAt = [...items].reverse().find((it) => it.at)?.at;
  return { ...base, ...rest, items, statusAt: lastAt ?? base.statusAt, instructions: rest.instructions ?? legacy ?? null };
};
