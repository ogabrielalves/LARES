import { Icon, type IconName } from '@/components/atoms/Icon';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import { useUiStore } from '@/stores/uiStore';
import styles from './AppRail.module.css';
import { useT } from '@/i18n';

function RailLink({ icon, label, active = false, onClick, className }: { icon: IconName; label: string; active?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={`${styles.btn} ${active ? styles.on : ''} ${className ?? ''}`}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}

export function AppRail({ active }: { active: 'agents' | 'usage' | 'schedules' | 'logs' }) {
  const t = useT();
  const openAgents = useUiStore((s) => s.openAgents);
  const openUsage = useUiStore((s) => s.openUsage);
  const openSchedules = useUiStore((s) => s.openSchedules);
  const openLogs = useUiStore((s) => s.openLogs);
  const openModal = useUiStore((s) => s.openModal);
  return (
    <nav className={styles.rail} aria-label={t('rail.nav')} data-tauri-drag-region>
      <div className={styles.lights}>
        <TrafficLights />
      </div>
      <RailLink icon="chats" label={t('rail.agents')} active={active === 'agents'} onClick={() => openAgents()} />
      <RailLink icon="pie" label={t('rail.usage')} active={active === 'usage'} onClick={openUsage} />
      <RailLink icon="clock" label={t('rail.schedules')} active={active === 'schedules'} onClick={openSchedules} />
      <RailLink icon="terminal" label={t('rail.logs')} active={active === 'logs'} onClick={openLogs} className={styles.bottom} />
      <RailLink icon="gear" label={t('rail.settings')} onClick={() => openModal({ name: 'settings' })} />
    </nav>
  );
}
