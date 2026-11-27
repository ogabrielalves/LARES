import { Switch } from '@/components/atoms/Switch';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import type { SpeechMode } from '@/stores/settingsStore';
import styles from '../SettingsPage.module.css';

type BehaviorTabProps = {
  mode: SpeechMode;
  notify: boolean;
  onMode: (m: SpeechMode) => void;
  onNotify: (on: boolean) => void;
};

/** Como os Claudes avisam e falam. */
export function BehaviorTab({ mode, notify, onMode, onNotify }: BehaviorTabProps) {
  return (
    <section className={styles.section} aria-labelledby="sec-comp">
      <div>
        <h2 id="sec-comp" className={styles.h2}>Comportamento</h2>
        <p className={styles.sub}>Como os Claudes avisam e falam com você. A voz de cada um fica nas configurações do Claude.</p>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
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
