// Bot do Telegram de um agente: fala direto com a API do Telegram (o token fica no Cofre).
const API = 'https://api.telegram.org';

export type TgChat = { id: number; type: string; title?: string; first_name?: string; username?: string };
export type TgUser = { id: number; is_bot: boolean; first_name: string; username?: string };
export type TgMessage = {
  message_id: number;
  from?: TgUser;
  chat: TgChat;
  text?: string;
  reply_to_message?: { from?: TgUser };
};
export type TgUpdate = { update_id: number; message?: TgMessage };

async function call<T>(token: string, method: string, body: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new Error('Sem conexão com o Telegram.');
  }
  const json = (await res.json().catch(() => null)) as { ok: boolean; result: T; description?: string } | null;
  if (!json?.ok) {
    if (res.status === 401) throw new Error('Token inválido. Copie de novo no @BotFather.');
    throw new Error(json?.description ?? `O Telegram respondeu ${res.status}.`);
  }
  return json.result;
}

/** O token tem o formato `123456:ABC…`? */
export const looksLikeToken = (t: string) => /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(t.trim());
/** O ID de chat é um número (negativo nos grupos). */
export const looksLikeChatId = (t: string) => /^-?\d{3,}$/.test(t.trim());

export const tgMe = (token: string) => call<TgUser>(token, 'getMe');
export const tgGetUpdates = (token: string, offset: number, timeout: number, signal: AbortSignal) =>
  call<TgUpdate[]>(token, 'getUpdates', { offset, timeout, allowed_updates: ['message'] }, signal);

/** Manda o texto, em pedaços de até 4000 caracteres (o limite do Telegram é 4096). Devolve o chat como o Telegram o vê. */
export async function tgSend(token: string, chatId: number | string, text: string): Promise<TgChat | null> {
  let chat: TgChat | null = null;
  const t = text.trim() || '(sem texto)';
  for (let i = 0; i < t.length; i += 4000) {
    const sent = await call<TgMessage>(token, 'sendMessage', { chat_id: chatId, text: t.slice(i, i + 4000) });
    chat = sent.chat;
  }
  return chat;
}

export const tgTyping = (token: string, chatId: number) => call<boolean>(token, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => false);

export const chatLabel = (c: TgChat) => c.title ?? c.first_name ?? c.username ?? String(c.id);
