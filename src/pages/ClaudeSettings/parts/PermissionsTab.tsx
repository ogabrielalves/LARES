import { Icon } from '@/components/atoms/Icon';
import { Switch } from '@/components/atoms/Switch';
import { setScreenControl } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import type { Agent } from '@/types/agent';
import styles from '../ClaudeSettingsPage.module.css';

/** Aba Permissões: o que o agente pode fazer no computador (vale na hora, sem Salvar). */
export function PermissionsTab({ agent }: { agent: Agent }) {
  const { id, config } = agent;
  const setConfig = useAgentsStore((s) => s.setConfig);
  return (
    <div className={`${styles.panel} ${styles.panelGeneral}`}>
      <p className={styles.note}>O que {config.name} pode fazer no seu computador. Muda na hora.</p>
      <div className={styles.behRow}>
        <span className={styles.behIcon} aria-hidden="true">
          <Icon name="monitor" size={18} />
        </span>
        <div className={styles.behText}>
          <div className={styles.behTitle}>Liberar controle da máquina</div>
          <div className={styles.behHint}>{config.screenControl ? 'Pode ver a tela e usar mouse e teclado.' : 'Não mexe na tela; usa outros meios.'}</div>
        </div>
        <Switch
          label="Liberar controle da máquina"
          checked={config.screenControl}
          disabled={!agent.alive}
          onChange={(v) => {
            setConfig(id, { screenControl: v });
            void setScreenControl(id, v).catch(() => setConfig(id, { screenControl: !v }));
          }}
        />
      </div>
    </div>
  );
}
