import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { looksLikeChatId, looksLikeToken, tgMe, tgSend } from '@/services/telegram';
import { vaultDelete, vaultList, vaultSave } from '@/services/vault';
import { useTelegramStore, vaultNameOf, type TelegramChat } from '@/stores/telegramStore';
import type { Agent } from '@/types/agent';
import styles from '../ClaudeSettingsPage.module.css';


/** Seção Apps: serviços para falar com o agente fora do LARES (por enquanto, o Telegram). */
export function AppsTab({ agent }: { agent: Agent }) {
  const link = useTelegramStore((s) => s.links.find((l) => l.agentId === agent.id));
  const removeChat = useTelegramStore((s) => s.removeChat);
  const removeLink = useTelegramStore((s) => s.remove);
  const [wizard, setWizard] = useState(false);
  const connected = !!link && link.chats.length > 0;

  const unlink = (chat: TelegramChat) => {
    if (!link) return;
    if (link.chats.length > 1) return removeChat(agent.id, chat.id);
    removeLink(agent.id); // era o último chat: o bot sai e o token também
    void vaultDelete(link.vaultId).catch(() => undefined);
  };

  return (
    <div className={`${styles.panel} ${styles.panelRot}`}>
      <p className={styles.note}>Serviços que {agent.config.name} pode usar para conversar com você fora do app.</p>
      <div className={styles.drGroupTitle}>Mensagens</div>
      <div className={styles.drList}>
        <div className={styles.appRow}>
          <span className={styles.appLogo} aria-hidden="true">
            <Icon name="telegram" size={24} fill="#fff" stroke="none" />
          </span>
          <div className={styles.behText}>
            <div className={styles.appName}>
              Telegram
              {connected && <span className={styles.appOk}>Conectado</span>}
            </div>
            <div className={styles.behHint}>Fale com {agent.config.name} pelo seu próprio bot do Telegram.</div>
          </div>
          {connected ? (
            <Button onClick={() => setWizard(true)}>Adicionar chat</Button>
          ) : (
            <Button icon={<Icon name="plus" size={15} strokeWidth={2.2} />} onClick={() => setWizard(true)}>
              Conectar
            </Button>
          )}
        </div>
        {connected && (
          <ul className={styles.appChats}>
            {link.chats.map((c) => (
              <li key={c.id}>
                <Icon name={c.kind === 'grupo' ? 'chats' : 'user'} size={15} />
                <span className={styles.appChatName}>{c.name}</span>
                <span className={styles.appChatKind}>{c.bot ?? (c.kind === 'grupo' ? 'Grupo' : 'Chat direto')}</span>
                <IconButton label={`Desvincular ${c.name}`} tone="muted" size={28} onClick={() => unlink(c)}>
                  <Icon name="close" size={14} strokeWidth={2.2} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      {connected && (
        <p className={styles.ctxNote}>
          <Icon name="info" size={14} />
          <span>Só os chats desta lista falam com {agent.config.name}. No grupo ele responde quando for mencionado. Funciona com o LARES aberto.</span>
        </p>
      )}
      <div className={styles.appMore}>
        <Icon name="grid" size={16} />
        Slack, WhatsApp e outros apps chegam em breve.
      </div>
      {wizard && <TelegramWizard agent={agent} onClose={() => setWizard(false)} />}
    </div>
  );
}

/** Conectar ao Telegram: token do bot e ID do usuário, teste, pronto. */
function TelegramWizard({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const link = useTelegramStore((s) => s.links.find((l) => l.agentId === agent.id));
  const setLink = useTelegramStore((s) => s.set);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [token, setToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [error, setError] = useState('');
  const ready = looksLikeToken(token) && looksLikeChatId(chatId);
  const name = agent.config.name;

  const connect = async () => {
    if (step !== 1) return;
    if (!looksLikeToken(token)) return setError('O token não parece certo. Ele tem números, dois pontos e letras, como 123456789:AAH…');
    if (!looksLikeChatId(chatId)) return setError('O ID deve ser só números, como 123456789.');
    setError('');
    setStep(2);
    try {
      const tok = token.trim();
      const id = chatId.trim();
      const me = await tgMe(tok);
      try {
        await tgSend(tok, id, `${name} conectado ao LARES. ${Number(id) < 0 ? 'Me mencione aqui para conversar.' : 'Pode escrever por aqui.'}`);
      } catch {
        throw new Error('Não consegui mandar a mensagem de teste. Abra o seu bot no Telegram, toque em Iniciar e confira o ID.');
      }
      const vname = vaultNameOf(agent.id);
      const old = (await vaultList()).find((v) => v.name === vname); // sobra de uma conexão anterior
      const vaultId = await vaultSave({ id: old?.id ?? null, name: vname, value: tok, note: `Token do bot do Telegram de ${name}`, secret: true });
      const entry: TelegramChat = { id: Number(id), name: `Você · ID ${id}`, kind: Number(id) < 0 ? 'grupo' : 'direto', bot: `Bot ••••${tok.slice(-4)}` };
      setLink({
        agentId: agent.id,
        vaultId,
        botName: me.first_name,
        botUser: me.username ?? '',
        chats: [...(link && link.vaultId === vaultId ? link.chats : []).filter((c) => c.id !== entry.id), entry],
      });
      setToken('');
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep(1);
    }
  };

  return createPortal(
    <ModalLayout titleId="tg-titulo" maxWidth={460} radius={22} onClose={onClose}>
      <div className={styles.tgBox}>
        <IconButton label="Fechar" tone="muted" size={36} onClick={onClose} style={{ position: 'absolute', top: 12, right: 12 }}>
          <Icon name="close" size={16} strokeWidth={2.2} />
        </IconButton>
        <div className={styles.tgHero} aria-hidden="true">
          <Bot color={agent.config.color} accessory={agent.config.accessory} size={52} label="" />
          <span className={styles.tgDots}><i /><i /><i /></span>
          <span className={styles.tgLogo}><Icon name="telegram" size={28} fill="#fff" stroke="none" /></span>
        </div>
        {step < 3 && (
          <div className={styles.tgSteps} aria-label={`Passo ${step} de 2`}>
            {[1, 2].map((n) => (
              <span key={n} className={styles.tgStep} style={{ width: n === step ? 22 : 6, background: n <= step ? '#2aabee' : 'var(--border)' }} />
            ))}
          </div>
        )}

        {step === 1 && (
          <>
            <div className={styles.tgHead}>
              <h2 id="tg-titulo" className={styles.tgTitle}>Conectar o seu Telegram</h2>
              <p className={styles.tgText}>Use um bot criado por você. As mensagens de {name} saem pelo seu bot, não por um bot do LARES.</p>
            </div>
            <form className={styles.tgForm} onSubmit={(e) => { e.preventDefault(); void connect(); }}>
              <div className={styles.drField}>
                <label htmlFor="tg-token" className={styles.drLabel}>Token do bot</label>
                <div className={styles.tgTokenRow}>
                  <input id="tg-token" className={`${styles.drInput} selectable`} type={showToken ? 'text' : 'password'} autoComplete="off" spellCheck={false} placeholder="123456789:AAH..." value={token} onChange={(e) => { setToken(e.target.value); setError(''); }} />
                  <IconButton label={showToken ? 'Esconder token' : 'Mostrar token'} tone="muted" size={36} onClick={() => setShowToken(!showToken)}>
                    <Icon name={showToken ? 'eyeOff' : 'eye'} size={17} />
                  </IconButton>
                </div>
                <span className={styles.tgHelp}>Crie o bot conversando com @BotFather no Telegram e cole aqui o token que ele enviar.</span>
              </div>
              <div className={styles.drField}>
                <label htmlFor="tg-uid" className={styles.drLabel}>Seu ID do Telegram</label>
                <input id="tg-uid" className={`${styles.drInput} ${styles.tgMono} selectable`} inputMode="numeric" autoComplete="off" placeholder="123456789" value={chatId} onChange={(e) => { setChatId(e.target.value.replace(/[^0-9-]/g, '')); setError(''); }} />
                <span className={styles.tgHelp}>É um número. Descubra o seu mandando uma mensagem para @userinfobot. Só esse ID poderá falar com o agente.</span>
              </div>
              {error && <p className={styles.error} role="alert">{error}</p>}
              <div className={styles.tgActions}>
                <Button type="button" onClick={onClose}>Cancelar</Button>
                <button type="submit" className={styles.tgGo} style={ready ? undefined : { background: 'var(--chip)', color: 'var(--muted)' }}>Testar e conectar</button>
              </div>
            </form>
          </>
        )}

        {step === 2 && (
          <>
            <span className={styles.spin} style={{ width: 40, height: 40, borderWidth: 3, borderTopColor: '#2aabee' }} aria-hidden="true" />
            <div className={styles.tgHead}>
              <h2 id="tg-titulo" className={styles.tgTitle}>Testando o bot</h2>
              <p className={styles.tgText}>Enviando uma mensagem de teste para o seu ID.</p>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <span className={styles.tgDone} aria-hidden="true"><Icon name="check" size={26} strokeWidth={2.6} /></span>
            <div className={styles.tgHead}>
              <h2 id="tg-titulo" className={styles.tgTitle}>Telegram conectado</h2>
              <p className={styles.tgText}>Mandamos uma mensagem de teste para o seu ID. Agora você pode falar com {name} pelo seu bot.</p>
            </div>
            <Button variant="primary" size="lg" onClick={onClose} style={{ width: '100%' }}>Concluir</Button>
          </>
        )}
      </div>
    </ModalLayout>,
    document.body,
  );
}
