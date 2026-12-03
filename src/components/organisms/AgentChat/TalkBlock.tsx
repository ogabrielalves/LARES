import { memo, useState } from 'react';
import { StatusDot } from '@/components/atoms/StatusDot';
import { Icon } from '@/components/atoms/Icon';
import { Bot } from '@/components/organisms/Bot';
import { useAgentsStore } from '@/stores/agentsStore';
import type { ChatItem, TalkPeer } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { clock } from '@/utils/chat';
import { isBusy } from '@/utils/labels';
import styles from './TalkBlock.module.css';

type TalkItem = Extract<ChatItem, { kind: 'talk' }>;

const Face = ({ who, size }: { who: Pick<TalkPeer, 'color' | 'accessory'>; size: number }) => (
  <Bot color={who.color} accessory={who.accessory} size={size} round label="" />
);

/**
 * Conversa entre dois agentes dentro do chat (design "Conversa entre agentes"): cabeçalho que recolhe,
 * mensagens enviadas e recebidas, "escrevendo…" e pausar/retomar. Quem pausa vale para os dois lados.
 */
export const TalkBlock = memo(function TalkBlock({ agentId, item }: { agentId: string; item: TalkItem }) {
  const [open, setOpen] = useState(true);
  const me = useAgentsStore((s) => s.agents[agentId]?.config);
  const meStatus = useAgentsStore((s) => s.agents[agentId]?.status);
  const peerStatus = useAgentsStore((s) => s.agents[item.peer.id]?.status);
  const peerAlive = useAgentsStore((s) => s.agents[item.peer.id]?.alive ?? false);
  const setPaused = useAgentsStore((s) => s.setTalkPaused);
  if (!me) return null;

  const { peer, msgs, paused } = item;
  const last = msgs[msgs.length - 1];
  // Quem deve a próxima mensagem: o outro, se a última foi minha; eu, se foi dele.
  const writer = last?.mine ? (peerAlive && peerStatus && isBusy(peerStatus) ? peer.name : null) : meStatus && isBusy(meStatus) ? me.name : null;
  const writing = !paused && writer ? `${writer} está escrevendo para ${last?.mine ? me.name : peer.name}…` : null;
  const sub = open
    ? `${paused ? 'Pausada · ' : ''}${msgs.length} ${msgs.length === 1 ? 'mensagem' : 'mensagens'}`
    : last
      ? `${last.mine ? me.name : peer.name}: ${last.text}`
      : '';

  return (
    <section className={`${styles.block} ${paused ? styles.paused : ''}`} aria-label={`Conversa entre ${me.name} e ${peer.name}`}>
      <div className={styles.head}>
        <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className={styles.badge} aria-hidden="true">
            <Icon name="swap" size={17} strokeWidth={2.2} />
          </span>
          <span className={styles.title}>
            <span className={styles.kicker}>Conversa entre agentes</span>
            <span className={styles.names}>
              <span className={styles.who}>
                <Face who={me} size={20} />
                {me.name}
              </span>
              <Icon name="swap" size={14} strokeWidth={2.4} />
              <span className={styles.who}>
                <Face who={peer} size={20} />
                {peer.name}
              </span>
            </span>
            <span className={styles.sub}>{sub}</span>
          </span>
          <span className={`${styles.chev} ${open ? styles.chevOpen : ''}`} aria-hidden="true">
            <Icon name="chevronDown" size={16} strokeWidth={2.2} />
          </span>
        </button>
        <span className={styles.sep} />
        <button
          type="button"
          className={styles.pause}
          aria-label={paused ? 'Retomar conversa' : 'Pausar conversa'}
          title={paused ? 'Retomar conversa' : 'Pausar conversa'}
          onClick={() => setPaused(agentId, peer.id, !paused)}
        >
          <Icon name={paused ? 'play' : 'pause'} size={15} />
        </button>
      </div>

      {open && (
        <div className={styles.list}>
          {msgs.map((m, i) => {
            const from = m.mine ? me : peer;
            const to = m.mine ? peer : me;
            const isLast = i === msgs.length - 1;
            return (
              <div key={m.id} className={styles.msg}>
                <div className={styles.rail}>
                  <Face who={from} size={28} />
                  <span className={styles.line} style={isLast && !writing ? { background: 'transparent' } : undefined} />
                </div>
                <div className={styles.body}>
                  <div className={styles.meta}>
                    <span className={styles.from}>{from.name}</span>
                    <Icon name="arrowRight" size={14} strokeWidth={2} />
                    <span className={styles.muted}>{to.name}</span>
                    <span className={styles.muted}>· {clock(m.at)}</span>
                    <span className={`${styles.tag} ${m.mine ? styles.tagOut : ''}`}>
                      <Icon name={m.mine ? 'arrowUpRight' : 'arrowDownLeft'} size={11} strokeWidth={2.8} />
                      {m.mine ? 'Enviada' : 'Recebida'}
                    </span>
                  </div>
                  <div className={`${styles.bubble} ${m.mine ? styles.bubbleOut : ''} selectable`}>{m.text}</div>
                  {m.files?.map((f) => (
                    <div key={f} className={styles.att} title={f}>
                      <Icon name="file" size={15} strokeWidth={2} />
                      {fileBaseName(f)}
                    </div>
                  ))}
                  {m.mine && (
                    <div className={styles.tick}>
                      <span style={{ color: isLast ? 'var(--muted)' : 'var(--cm)', display: 'inline-flex' }}>
                        <Icon name={isLast ? 'check' : 'checks'} size={15} strokeWidth={2.2} />
                      </span>
                      {isLast ? 'Entregue' : `Lida por ${to.name}`}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {writing && (
            <div className={styles.writing} role="status">
              <Face who={last?.mine ? peer : me} size={28} />
              <span className={styles.writingText}>
                <StatusDot kind="digitando" size={12} decorative />
                {writing}
              </span>
            </div>
          )}
        </div>
      )}

      {paused && <div className={styles.pausedNote}>Conversa pausada. Nenhum dos dois manda mensagem até você retomar.</div>}
    </section>
  );
});
