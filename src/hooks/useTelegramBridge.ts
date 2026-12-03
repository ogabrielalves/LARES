// Liga cada agente ao bot do Telegram dele: mensagens dos chats liberados viram mensagens do agente
// e a resposta volta para o mesmo chat. Só funciona com o app aberto.
import { useEffect } from 'react';
import { useAgentActions } from '@/hooks/useAgentActions';
import { tgGetUpdates, tgSend, tgTyping, type TgMessage } from '@/services/telegram';
import { vaultValue } from '@/services/vault';
import { useAgentsStore } from '@/stores/agentsStore';
import { useTelegramStore, type TelegramLink } from '@/stores/telegramStore';
import { isBusy } from '@/utils/labels';

/** Chats que esperam a resposta de cada agente (quem mandou a última mensagem, ou todos, numa rotina). */
const waiting = new Map<string, Set<number>>();
/** Já avisou que o agente precisa de aprovação neste turno. */
const warned = new Set<string>();

/** Pede que a próxima resposta do agente também vá para o Telegram (usado pelas rotinas). */
export function replyToTelegram(agentId: string) {
  const link = useTelegramStore.getState().links.find((l) => l.agentId === agentId);
  if (!link || link.chats.length === 0) return;
  waiting.set(agentId, new Set(link.chats.map((c) => c.id)));
}

const mentions = (text: string, bot: string) => text.toLowerCase().includes(`@${bot.toLowerCase()}`);
const stripMention = (text: string, bot: string) => text.replace(new RegExp(`@${bot}`, 'ig'), '').trim();

export function useTelegramBridge() {
  const links = useTelegramStore((s) => s.links);
  const { sendTo } = useAgentActions();

  // Uma escuta por agente conectado.
  const key = links.map((l) => `${l.agentId}:${l.vaultId}:${l.chats.map((c) => c.id).join(',')}`).join('|');
  useEffect(() => {
    const stops = useTelegramStore.getState().links.map((l) => listen(l, sendTo));
    return () => stops.forEach((s) => s());
  }, [key, sendTo]);

  // Quando o agente termina o turno, a resposta vai para quem perguntou.
  useEffect(
    () =>
      useAgentsStore.subscribe((s, prev) => {
        for (const [agentId, chats] of waiting) {
          const a = s.agents[agentId];
          const before = prev.agents[agentId];
          if (!a || !before || a.status === before.status) continue;
          const link = useTelegramStore.getState().links.find((l) => l.agentId === agentId);
          if (!link) continue;
          if (a.status === 'waitingUser' && !warned.has(agentId)) {
            warned.add(agentId);
            void push(link, chats, `${a.config.name} precisa da sua aprovação ou resposta no LARES.`);
          } else if (isBusy(before.status) && !isBusy(a.status)) {
            waiting.delete(agentId);
            warned.delete(agentId);
            const text = a.status === 'error' ? `${a.config.name} parou com um erro. Veja no LARES.` : a.lastText;
            // "Sem novidades." de uma rotina silenciosa também é enviada: quem pediu a rotina quer saber que rodou.
            void push(link, chats, text);
          }
        }
      }),
    [],
  );
}

async function push(link: TelegramLink, chats: Set<number>, text: string) {
  try {
    const token = await vaultValue(link.vaultId);
    for (const id of chats) await tgSend(token, id, text);
  } catch (e) {
    console.warn('[LARES] Telegram: não enviei a resposta:', e);
  }
}

/** Escuta o bot até `stop`. */
function listen(link: TelegramLink, sendTo: (ids: string[], text: string) => Promise<void>) {
  const ctl = new AbortController();
  const allowed = new Map(link.chats.map((c) => [c.id, c]));
  const handle = (m: TgMessage) => {
    const chat = allowed.get(m.chat.id);
    const raw = m.text?.trim();
    if (!chat || !raw || m.from?.is_bot) return; // só os chats liberados, só texto
    let text = raw;
    if (chat.kind === 'grupo') {
      const toBot = mentions(raw, link.botUser) || m.reply_to_message?.from?.username?.toLowerCase() === link.botUser.toLowerCase();
      if (!toBot) return; // no grupo só responde quando for chamado
      text = stripMention(raw, link.botUser);
    }
    if (!text || text.startsWith('/')) return;
    const agent = useAgentsStore.getState().agents[link.agentId];
    if (!agent?.alive) {
      void vaultValue(link.vaultId).then((t) => tgSend(t, chat.id, 'Este agente não está rodando no LARES agora.')).catch(() => undefined);
      return;
    }
    const set = waiting.get(link.agentId) ?? new Set<number>();
    set.add(chat.id);
    waiting.set(link.agentId, set);
    void vaultValue(link.vaultId).then((t) => tgTyping(t, chat.id)).catch(() => undefined);
    void sendTo([link.agentId], `[Telegram · ${chat.name}]\n${text}`);
  };

  void (async () => {
    let token: string;
    try {
      token = await vaultValue(link.vaultId);
    } catch {
      console.warn('[LARES] Telegram: o token sumiu do Cofre. Conecte de novo em Apps.');
      return;
    }
    let offset = 0;
    try {
      // Ignora o que chegou com o app fechado: só vale o que for escrito daqui para frente.
      const old = await tgGetUpdates(token, -1, 0, ctl.signal);
      if (old.length) offset = old[old.length - 1].update_id + 1;
    } catch {
      /* tenta no laço abaixo */
    }
    while (!ctl.signal.aborted) {
      try {
        const updates = await tgGetUpdates(token, offset, 25, ctl.signal);
        for (const u of updates) {
          offset = u.update_id + 1;
          if (u.message) handle(u.message);
        }
      } catch (e) {
        if (ctl.signal.aborted) return;
        console.warn('[LARES] Telegram:', (e as Error).message);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  })();

  return () => ctl.abort();
}
