import { memo, useEffect, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { nextDue, useScheduleStore } from '@/stores/scheduleStore';
import { useUiStore } from '@/stores/uiStore';
import type { ChatItem } from '@/types/agent';
import { clock } from '@/utils/chat';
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

/**
 * Agendamento dentro do chat: "Agendado" quando o agente marca (com contagem regressiva ao vivo) e
 * "Hora do agendamento" quando o alerta dispara. Mesmo desenho do bloco de conversa entre agentes, em azul e âmbar.
 */
export const ScheduleBlock = memo(function ScheduleBlock({ item }: { item: ScheduleItem }) {
  const { phase, info } = item;
  const alert = phase === 'alert';
  const live = useScheduleStore((s) => s.items.find((x) => x.id === info.scheduleId));
  const cancel = useScheduleStore((s) => s.remove);
  const openSchedules = useUiStore((s) => s.openSchedules);
  const [now, setNow] = useState(() => Date.now());
  const counting = !alert && !!live && !live.paused && !live.done;
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [counting]);

  const next = live ? nextDue(live, now) : info.due;
  let status: string;
  if (alert) status = info.kind === 'every' && live ? `Próxima às ${clock(nextDue(live, now))}` : 'Executando agora';
  else if (!live) status = 'Removido de Agendamentos';
  else if (live.paused) status = 'Em pausa';
  else if (live.done) status = 'Já executado';
  else status = `${info.kind === 'every' ? 'Próxima' : 'Executa'} às ${clock(next)} · faltam ${countdown(next - now)}`;

  return (
    <section className={`${styles.block} ${alert ? styles.alert : ''}`} aria-label={alert ? `Hora do agendamento ${info.name}` : `Agendado: ${info.name}`}>
      <div className={styles.head}>
        <span className={styles.badge} aria-hidden="true">
          <Icon name={alert ? 'bell' : 'clock'} size={17} strokeWidth={2.2} />
        </span>
        <span className={styles.title}>
          <span className={styles.kicker}>{alert ? 'Chegou a hora' : 'Agendado'}</span>
          <span className={styles.name}>{info.name}</span>
          <span className={styles.sub} role={alert ? 'status' : undefined}>
            {status}
          </span>
        </span>
        <span className={styles.chip}>
          <Icon name={info.kind === 'every' ? 'swap' : 'calendar'} size={12} strokeWidth={2.4} />
          {repeatText(info.kind, info.min)}
        </span>
      </div>
      <div className={styles.body}>
        {info.quote && <p className={`${styles.quote} selectable`}>“{info.quote}”</p>}
        <p className={`${styles.act} selectable`}>{info.act}</p>
      </div>
      <div className={styles.foot}>
        <span className={styles.at}>{alert ? `Marcado para ${clock(info.due)}` : `Pedido às ${clock(item.at ?? info.due)}`}</span>
        <span className={styles.spacer} />
        {!alert && live && !live.done && (
          <button type="button" className={`${styles.btn} ${styles.danger}`} onClick={() => cancel(info.scheduleId)}>
            Cancelar
          </button>
        )}
        <button type="button" className={styles.btn} onClick={openSchedules}>
          Ver em Agendamentos
          <Icon name="arrowRight" size={13} strokeWidth={2.2} />
        </button>
      </div>
    </section>
  );
});
