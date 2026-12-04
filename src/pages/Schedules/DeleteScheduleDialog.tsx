import { createPortal } from 'react-dom';
import { Icon } from '@/components/atoms/Icon';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import type { Agent } from '@/types/agent';
import styles from './DeleteScheduleDialog.module.css';

type Props = {
  title: string;
  lead: string;
  /** Nome do agendamento ou da rotina. */
  name: string;
  agent: Agent;
  /** Linha de baixo do nome (quando executa, quando repete). */
  sub: string;
  bullets: string[];
  /** Mostra "Pausar em vez de apagar" (só quando ainda está ativo). */
  onPause?: () => void;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Confirmação de apagar um agendamento ou uma rotina (design "Agendamentos V2"). */
export function DeleteScheduleDialog({ title, lead, name, agent, sub, bullets, onPause, confirmLabel, onCancel, onConfirm }: Props) {
  const { color, accessory, name: agentName } = agent.config;
  return createPortal(
    <ModalLayout titleId="agendamento-apagar-titulo" maxWidth={440} radius={24} role="alertdialog" onClose={onCancel}>
      <div className={styles.box}>
        <span className={styles.icon} aria-hidden="true">
          <Icon name="trash" size={26} strokeWidth={2} />
        </span>
        <h2 id="agendamento-apagar-titulo" className={styles.title}>{title}</h2>
        <p className={styles.lead}>{lead}</p>
        <div className={styles.card}>
          <Bot color={color} accessory={accessory} size={38} round label="" />
          <span className={styles.cardText}>
            <span className={styles.cardName}>{name}</span>
            <span className={styles.cardSub}>{agentName} · {sub}</span>
          </span>
        </div>
        <ul className={styles.bullets}>
          {bullets.map((b) => (
            <li key={b}>
              <Icon name="close" size={16} strokeWidth={2.4} />
              {b}
            </li>
          ))}
        </ul>
        {onPause && (
          <button type="button" className={styles.pause} onClick={onPause}>
            <Icon name="pause" size={15} strokeWidth={2.2} />
            Pausar em vez de apagar
          </button>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.keep} onClick={onCancel} autoFocus>Manter</button>
          <button type="button" className={styles.del} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </ModalLayout>,
    document.body,
  );
}
