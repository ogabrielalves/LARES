import { Switch } from '@/components/atoms/Switch';
import styles from '../SettingsPage.module.css';

type DisplayTabProps = {
  island: boolean;
  dock: boolean;
  onIsland: (on: boolean) => void;
  onDock: (on: boolean) => void;
};

/** O que o Claudios mostra na tela fora da janela do app. */
export function DisplayTab({ island, dock, onIsland, onDock }: DisplayTabProps) {
  return (
    <section className={styles.section} aria-labelledby="sec-exib">
      <div>
        <h2 id="sec-exib" className={styles.h2}>Exibição</h2>
        <p className={styles.sub}>O que aparece na sua tela para acompanhar os Claudes, mesmo com o app minimizado. Seguem o tema claro ou escuro do app.</p>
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
