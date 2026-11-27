import { Switch } from '@/components/atoms/Switch';
import { ThemeSwitch } from '@/components/molecules/ThemeSwitch';
import { useUiStore } from '@/stores/uiStore';
import styles from '../SettingsPage.module.css';

type DisplayTabProps = {
  island: boolean;
  dock: boolean;
  onIsland: (on: boolean) => void;
  onDock: (on: boolean) => void;
};

/** Aparência: tema do app e o que o Claudios mostra na tela fora da janela. */
export function DisplayTab({ island, dock, onIsland, onDock }: DisplayTabProps) {
  const theme = useUiStore((s) => s.theme);
  return (
    <section className={styles.section} aria-labelledby="sec-exib">
      <div>
        <h2 id="sec-exib" className={styles.h2}>Aparência</h2>
        <p className={styles.sub}>O tema do app e o que aparece na sua tela para acompanhar os agentes, mesmo com o app minimizado.</p>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>Tema</div>
            <div className={styles.prefHint}>{theme === 'dark' ? 'Modo escuro. A ilha e o dock seguem o mesmo tema.' : 'Modo claro. A ilha e o dock seguem o mesmo tema.'}</div>
          </div>
          <ThemeSwitch />
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>Ilha no topo da tela</div>
            <div className={styles.prefHint}>Uma pílula flutuante mostra o que cada Claude está fazendo. Passe o mouse para ver todos.</div>
          </div>
          <Switch checked={island} onChange={onIsland} label="Ilha no topo da tela" />
        </div>
        <div className={`${styles.prefRow} ${styles.prefDivider}`}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>Dock lateral</div>
            <div className={styles.prefHint}>Uma barra na borda direita da tela com os Claudes. Passe o mouse para ver o que cada um faz.</div>
          </div>
          <Switch checked={dock} onChange={onDock} label="Dock lateral" />
        </div>
      </div>
    </section>
  );
}
