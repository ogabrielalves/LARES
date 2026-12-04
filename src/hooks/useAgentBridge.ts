import { useEffect } from 'react';
import { engineName } from '@/components/atoms/EngineIcon';
import { bridgeReply, onBridgeRequest, type BridgeRequest } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import { useScheduleStore } from '@/stores/scheduleStore';
import type { Agent } from '@/types/agent';

/** Mensagens que uma conversa entre dois agentes aguenta antes de pausar sozinha (evita ciclos sem fim). */
export const TALK_LIMIT = 40;

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** O agente pelo nome: igual (sem acento nem maiúsculas) ou, se só um combinar, o que contém o texto. */
function pickTarget(others: Agent[], to: string): Agent | 'many' | null {
  const want = plain(to);
  if (!want) return null;
  const exact = others.filter((a) => plain(a.config.name) === want);
  if (exact.length === 1) return exact[0];
  const near = exact.length ? exact : others.filter((a) => plain(a.config.name).includes(want));
  return near.length === 1 ? near[0] : near.length > 1 ? 'many' : null;
}

const describe = (a: Agent) =>
  `- ${a.config.name}${a.config.title ? ` — ${a.config.title}` : ''} (${engineName(a.config.engine ?? 'claude')}, ${a.alive ? 'ligado' : 'desligado'})`;

/** A conversa mais recente de `me` com `peerId`. */
const lastTalk = (me: Agent, peerId: string) => {
  for (let i = me.items.length - 1; i >= 0; i--) {
    const it = me.items[i];
    if (it.kind === 'talk' && it.peer.id === peerId) return it;
  }
  return null;
};

async function handle(req: BridgeRequest) {
  const { agents, order, recordTalk, setTalkPaused, recordSchedule } = useAgentsStore.getState();
  const reply = (ok: boolean, text: string, deliver?: Parameters<typeof bridgeReply>[3]) => bridgeReply(req.reqId, ok, text, deliver).catch(() => undefined);
  const me = agents[req.from];
  if (!me) return reply(false, 'Não achei você na lista de agentes do LARES.');
  const others = order.map((id) => agents[id]).filter((a): a is Agent => !!a && a.id !== me.id);

  if (req.op === 'schedule') {
    const a = req.args ?? {};
    const str = (k: string) => (typeof a[k] === 'string' ? (a[k] as string).trim() : '');
    const min = Math.round(Number(a.minutes));
    const name = str('name');
    const act = str('action');
    if (!name || !act) return reply(false, 'Faltou o nome ou a instrução do agendamento.');
    if (!Number.isFinite(min) || min < 1 || min > 60 * 24 * 30) return reply(false, 'minutes deve ser um número de 1 a 43200.');
    const kind = a.kind === 'every' ? 'every' : 'once';
    const made = useScheduleStore.getState().create({ agentId: me.id, name, short: str('short') || name, act, quote: str('quote'), kind, min });
    recordSchedule(me.id, 'created', { scheduleId: made.id, name: made.name, act: made.act, quote: made.quote, kind: made.kind, min: made.min, due: made.due, made: made.made });
    return reply(true, kind === 'every' ? `Agendado: a cada ${min} min. O usuário já vê um cartão de agendamento no chat e em Agendamentos. Confirme em uma frase curta, sem repetir os detalhes.` : `Agendado para daqui a ${min} min. O usuário já vê um cartão de agendamento no chat e em Agendamentos. Confirme em uma frase curta, sem repetir os detalhes.`);
  }

  if (req.op === 'list') return reply(true, others.length ? others.map(describe).join('\n') : 'Não há outros agentes no LARES.');

  const text = (req.text ?? '').trim();
  if (!text) return reply(false, 'A mensagem está vazia.');
  const target = pickTarget(others, req.to ?? '');
  const names = others.map((a) => a.config.name).join(', ') || 'nenhum';
  if (target === 'many') return reply(false, `Mais de um agente combina com "${req.to}". Use o nome completo. Agentes: ${names}.`);
  if (!target) return reply(false, `Não achei um agente chamado "${req.to}". Agentes: ${names}.`);
  if (!target.alive) return reply(false, `${target.config.name} está desligado agora. Avise o usuário.`);

  const talk = lastTalk(me, target.id);
  if (talk?.paused) return reply(false, `O usuário pausou a conversa com ${target.config.name}. Não envie mais mensagens a ele até ela ser retomada; se precisar, avise o usuário.`);
  if (talk && talk.msgs.length >= TALK_LIMIT) {
    setTalkPaused(me.id, target.id, true);
    return reply(false, `A conversa com ${target.config.name} chegou a ${TALK_LIMIT} mensagens e foi pausada para o usuário conferir. Não envie mais até ela ser retomada.`);
  }

  const files = (Array.isArray(req.files) ? req.files : []).filter((f): f is string => typeof f === 'string' && f.trim() !== '');
  recordTalk(me.id, target.id, text, files);
  return reply(true, `Mensagem enviada a ${target.config.name}. A resposta chega depois, como uma mensagem dele para você: siga com o que estava fazendo.`, {
    toId: target.id,
    fromName: me.config.name,
    text,
    files,
  });
}

/** Atende os pedidos dos agentes para conversar entre si (ver `src-tauri/src/bridge.rs`). */
export function useAgentBridge() {
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void onBridgeRequest((r) => void handle(r)).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);
}
