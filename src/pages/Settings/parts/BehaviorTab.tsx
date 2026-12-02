import { useT } from '@/i18n';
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
  const t = useT();
  return (
    <section className={styles.section} aria-labelledby="sec-comp">
      <div>
        <h2 id="sec-comp" className={styles.h2}>{t('behavior.title')}</h2>
        <p className={styles.sub}>{t('behavior.sub')}</p>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>{t('behavior.notify')}</div>
            <div className={styles.prefHint}>{t('behavior.notify.hint')}</div>
          </div>
          <Switch checked={notify} onChange={onNotify} label={t('behavior.notify')} />
        </div>
        <div className={`${styles.prefRow} ${styles.prefDivider}`}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>{t('behavior.speaks')}</div>
            <div className={styles.prefHint}>
              {t(mode === 'live' ? 'behavior.speaks.live' : 'behavior.speaks.summary')}
            </div>
          </div>
          <SegmentedControl
            label={t('behavior.speaks')}
            value={mode}
            onChange={onMode}
            options={[
              { value: 'summary', label: t('behavior.speaks.summaryOpt') },
              { value: 'live', label: t('behavior.speaks.liveOpt') },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
