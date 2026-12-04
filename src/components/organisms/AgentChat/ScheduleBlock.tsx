import { memo, useEffect, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { nextDue, useScheduleStore, type Schedule } from '@/stores/scheduleStore';
import { useUiStore } from '@/stores/uiStore';
import type { ChatItem } from '@/types/agent';
import { useAgentsStore } from '@/stores/agentsStore';
import { clock, dayLabel } from '@/utils/chat';
import styles from './ScheduleBlock.module.css';

type ScheduleItem = Extract<ChatItem, { kind: 'schedule' }>;

const p2 = (n: number) => String(n).padStart(2, '0');
const repeatText = (kind: 'once' | 'every', min: number) =>
  kind === 'every' ? `A cada ${min >= 60 && min % 60 === 0 ? `${min / 60} h` : `${min} min`}` : 'Uma vez';
const countdown = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${p2(m)}:${p2(s % 60)}` : `${p2(m)}:${p2(s % 60)}`;
};

/** "ontem às 17:00", "hoje às 09:00" ou "em 27/11 às 09:00". */
const whenPhrase = (ms: number) => {
  const d = dayLabel(ms);
  return `${d === 'Hoje' || d === 'Ontem' ? d.toLowerCase() : `em ${d}`} às ${clock(ms)}`;
};

/**
 * Alerta de agendamento no chat (design "Chat V2 · Agendamento disparou"): cartão central de borda
 * tracejada, com o relógio, a hora do disparo, o pedido original e a instrução que o agente recebeu.
 */
function AlertCard({ agentId, item }: { agentId: string; item: ScheduleItem }) {
  const { info } = item;
  const agentName = useAgentsStore((s) => s.agents[agentId]?.config.name) ?? 'o agente';
  const madeAt = useScheduleStore((s) => s.items.find((x) => x.id === info.scheduleId)?.made) ?? info.made;
  const [open, setOpen] = useState(false);
  return (
    <section className={styles.ev} aria-label={`Agendamento disparou: ${info.name}`}>
      <div className={styles.evHead}>
        <span className={styles.evTile} aria-hidden="true">
          <Icon name="alarm" size={20} strokeWidth={2} />
          <span className={styles.evLive} />
        </span>
        <div className={styles.evTitle}>
          <div className={styles.evKicker}>Agendamento disparou</div>
          <div className={styles.evName}>{info.name}</div>
        </div>
        <span className={styles.evPill}>{clock(item.at ?? info.due)} · automático</span>
      </div>
      {(info.quote || madeAt) && (
        <div className={styles.evText}>
          Você pediu isso{madeAt ? ` ${whenPhrase(madeAt)}` : ''}
          {info.quote ? ': ' : '.'}
          {info.quote && <i className="selectable">“{info.quote}”</i>}
        </div>
      )}
      <div>
        <button type="button" className={styles.evToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="chevron" size={14} strokeWidth={2.2} style={{ transform: `rotate(${open ? 90 : 0}deg)`, transition: 'transform .2s' }} />
          {open ? 'Esconder instrução enviada' : `Ver instrução enviada ao ${agentName}`}
        </button>
        {open && <div className={`${styles.evInstr} selectable`}>{info.act}</div>}
      </div>
    </section>
  );
}

const inPhrase = (ms: number) => {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `em ${min} ${min === 1 ? 'minuto' : 'minutos'}`;
  const h = Math.round(min / 60);
  if (h < 48) return `em ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24);
  return `em ${d} dias`;
};

const whenChip = (ms: number) => `${dayLabel(ms)}, ${clock(ms)}`;

export const ScheduleBlock = memo(function ScheduleBlock({ agentId, item }: { agentId: string; item: ScheduleItem }) {
  const { phase, info } = item;
  const live = useScheduleStore((s) => s.items.find((x) => x.id === info.scheduleId));
  const remove = useScheduleStore((s) => s.remove);
  const restore = useScheduleStore((s) => s.restore);
  const agentName = useAgentsStore((s) => s.agents[agentId]?.config.name) ?? 'o agente';
  const openSchedules = useUiStore((s) => s.openSchedules);
  const [removed, setRemoved] = useState<Schedule | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const counting = phase !== 'alert' && !!live && !live.paused && !live.done;
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [counting]);

  if (phase === 'alert') return <AlertCard agentId={agentId} item={item} />;

  const cancelled = !live;
  const next = live ? nextDue(live, now) : info.due;
  const pill = cancelled ? (removed ? 'Cancelado' : 'Removido') : live.paused ? 'Em pausa' : live.done ? 'Já executado' : 'Agendado';
  const tone = cancelled ? 'off' : live.paused || live.done ? 'idle' : 'on';
  const eta = cancelled ? 'Não vai disparar' : live.paused ? 'Pausado em Agendamentos' : live.done ? 'Já disparou' : `${inPhrase(next - now)} · faltam ${countdown(next - now)}`;
  const cancel = () => {
    if (!live) return;
    setRemoved(live);
    remove(live.id);
  };
  const undo = () => {
    if (!removed) return;
    restore(removed);
    setRemoved(null);
  };

  return (
    <section className={styles.made} data-tone={tone} aria-label={`${cancelled ? 'Agendamento cancelado' : 'Agendamento criado'}: ${info.name}`}>
      <div className={styles.madeHead}>
        <span className={styles.madeTile} aria-hidden="true">
          <Icon name="alarm" size={22} strokeWidth={2} />
        </span>
        <div className={styles.title}>
          <div className={styles.madeKicker}>{cancelled ? 'Agendamento cancelado' : 'Agendamento criado'}</div>
          <div className={styles.madeName}>{info.name}</div>
        </div>
        <span className={styles.madePill}>{pill}</span>
      </div>
      <div className={styles.madeChips}>
        <span className={styles.madeChip}>
          <Icon name="calendar" size={14} />
          {info.kind === 'every' ? `${repeatText(info.kind, info.min)} · próxima ${clock(next)}` : whenChip(next)}
        </span>
        <span className={`${styles.madeChip} ${styles.madeMuted}`} role={counting ? 'timer' : undefined}>
          {eta}
        </span>
        <span className={`${styles.madeChip} ${styles.madeMuted}`}>Feito por {agentName}</span>
      </div>
      <div className={styles.madeWarn}>
        <Icon name="info" size={16} />
        Só dispara se o LARES estiver aberto nessa hora.
      </div>
      <div className={styles.madeFoot}>
        <button type="button" className={styles.madeLink} onClick={openSchedules}>
          Ver em Agendamentos
          <Icon name="chevron" size={14} />
        </button>
        <span className={styles.spacer} />
        {live && !live.done && (
          <button type="button" className={`${styles.madeBtn} ${styles.danger}`} onClick={cancel}>
            Cancelar agendamento
          </button>
        )}
        {cancelled && removed && (
          <button type="button" className={`${styles.madeBtn} ${styles.madeBtnBox}`} onClick={undo}>
            Desfazer
          </button>
        )}
      </div>
    </section>
  );
});
