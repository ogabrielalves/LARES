import { Switch } from '@/components/atoms/Switch';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import type { SpeechMode } from '@/stores/settingsStore';
import styles from '../SettingsPage.module.css';

type BehaviorTabProps = {
  mode: SpeechMode;
  notify: boolean;
  island: boolean;
  dock: boolean;
  onMode: (m: SpeechMode) => void;
  onNotify: (on: boolean) => void;
  onIsland: (on: boolean) => void;
  onDock: (on: boolean) => void;
};

/** Como os Claudes aparecem na tela, avisam e falam. */
export function BehaviorTab({ mode, notify, island, dock, onMode, onNotify, onIsland, onDock }: BehaviorTabProps) {
  return (
    <section className={styles.section} aria-labelledby="sec-comp">
      <div>
        <h2 id="sec-comp" className={styles.h2}>Comportamento</h2>
        <p className={styles.sub}>Como os Claudes aparecem na tela e avisam você. A voz de cada um fica nas configurações do Claude.</p>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>Ilha no topo da tela</div>
            <div className={styles.prefHint}>Uma pílula flutuante mostra o que cada Claude está fazendo, mesmo com o app minimizado.</div>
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
        <div className={`${styles.prefRow} ${styles.prefDivider}`}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>Notificações do sistema</div>
            <div className={styles.prefHint}>Avisa quando um Claude termina ou está aguardando você.</div>
          </div>
          <Switch checked={notify} onChange={onNotify} label="Notificações do sistema" />
        </div>
        <div className={`${styles.prefRow} ${styles.prefDivider}`}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>Quando o Claude fala</div>
            <div className={styles.prefHint}>
              {mode === 'live' ? 'Ele vai falando enquanto trabalha.' : 'Ele fala só um resumo quando termina.'}
            </div>
          </div>
          <SegmentedControl
            label="Quando o Claude fala"
            value={mode}
            onChange={onMode}
            options={[
              { value: 'summary', label: 'Resumo no fim' },
              { value: 'live', label: 'Em tempo real' },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
