import { Icon } from '@/components/atoms/Icon';
import { Pill } from '@/components/atoms/Pill';
import type { AgentStatus } from '@/types/agent';
import { statusLabel } from '@/utils/labels';
import styles from './StatusPill.module.css';

type StatusPillProps = { status: AgentStatus; tool: string | null };

export function StatusPill({ status, tool }: StatusPillProps) {
  return (
    <span key={status} className="pop-in" style={{ display: 'inline-flex' }}>
      <Pill tone={status === 'error' ? 'danger' : 'agent'}>
        {status === 'waitingUser' && (
          <span className={styles.bell} aria-hidden="true">
            <span className={styles.ding}>
              <Icon name="bell" size={15} strokeWidth={2.2} />
            </span>
            <span className={styles.dot} />
          </span>
        )}
        {statusLabel(status, tool)}
      </Pill>
    </span>
  );
}
