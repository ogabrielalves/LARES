import { Icon, type IconName } from '@/components/atoms/Icon';
import { TrafficLights } from '@/components/molecules/TrafficLights';
import { useUiStore } from '@/stores/uiStore';
import styles from './AppRail.module.css';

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

/** Barra de navegação da esquerda: botões da janela, Agentes, Uso e Configurações. */
export function AppRail({ active }: { active: 'agents' | 'usage' }) {
  const openAgents = useUiStore((s) => s.openAgents);
  const openUsage = useUiStore((s) => s.openUsage);
  const openModal = useUiStore((s) => s.openModal);
  return (
    <nav className={styles.rail} aria-label="Navegação" data-tauri-drag-region>
      <div className={styles.lights}>
        <TrafficLights />
      </div>
      <RailLink icon="chat" label="Agentes" active={active === 'agents'} onClick={() => openAgents()} />
      <RailLink icon="chart" label="Uso" active={active === 'usage'} onClick={openUsage} />
      <RailLink icon="gear" label="Configurações" onClick={() => openModal({ name: 'settings' })} className={styles.bottom} />
    </nav>
  );
}
