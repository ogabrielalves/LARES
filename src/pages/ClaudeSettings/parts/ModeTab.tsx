import { ModePicker } from '@/components/molecules/ModePicker';
import type { Agent, PermissionMode } from '@/types/agent';
import { isBusy } from '@/utils/labels';
import styles from '../ClaudeSettingsPage.module.css';

export function ModeTab({ agent, mode, onMode }: { agent: Agent; mode: PermissionMode; onMode: (m: PermissionMode) => void }) {
  const busy = isBusy(agent.status);
  return (
    <div className={`${styles.panel} ${styles.panelGeneral}`}>
      <p className={styles.note}>
        {busy ? `${agent.config.name} está trabalhando. Pare a tarefa ou espere terminar para mudar o modo.` : `Como ${agent.config.name} trabalha. A conversa continua; tarefas em segundo plano são encerradas.`}
      </p>
      <ModePicker value={mode} engine={agent.config.engine} onChange={onMode} disabled={busy} />
    </div>
  );
}
