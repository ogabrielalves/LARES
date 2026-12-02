import { LANGS, translate, useT, type Lang } from '@/i18n';
import { Icon } from '@/components/atoms/Icon';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { Switch } from '@/components/atoms/Switch';
import { ThemeSwitch } from '@/components/molecules/ThemeSwitch';
import { useUiStore } from '@/stores/uiStore';
import styles from '../SettingsPage.module.css';

type DisplayTabProps = {
  lang: Lang;
  onLang: (l: Lang) => void;
  island: boolean;
  dock: boolean;
  onIsland: (on: boolean) => void;
  onDock: (on: boolean) => void;
};

/** Aparência: tema do app e o que o LARES mostra na tela fora da janela. */
export function DisplayTab({ lang, onLang, island, dock, onIsland, onDock }: DisplayTabProps) {
  const t = useT();
  const theme = useUiStore((s) => s.theme);
  return (
    <section className={styles.section} aria-labelledby="sec-exib">
      <div>
        <h2 id="sec-exib" className={styles.h2}>{t('appearance.title')}</h2>
        <p className={styles.sub}>{t('appearance.sub')}</p>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <span className={styles.prefIcon} aria-hidden="true"><Icon name="globe" size={20} /></span>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>{t('appearance.language')}</div>
            <div className={styles.prefHint}>{translate(lang, `appearance.language.${lang}`)}</div>
          </div>
          <SegmentedControl<Lang>
            label={t('appearance.language')}
            value={lang}
            onChange={onLang}
            options={LANGS.map((l) => ({ value: l.id, label: l.label }))}
          />
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>{t('appearance.theme')}</div>
            <div className={styles.prefHint}>{t(theme === 'dark' ? 'appearance.theme.dark' : 'appearance.theme.light')}</div>
          </div>
          <ThemeSwitch />
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.prefRow}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>{t('appearance.island')}</div>
            <div className={styles.prefHint}>{t('appearance.island.hint')}</div>
          </div>
          <Switch checked={island} onChange={onIsland} label={t('appearance.island')} />
        </div>
        <div className={`${styles.prefRow} ${styles.prefDivider}`}>
          <div className={styles.prefText}>
            <div className={styles.prefTitle}>{t('appearance.dock')}</div>
            <div className={styles.prefHint}>{t('appearance.dock.hint')}</div>
          </div>
          <Switch checked={dock} onChange={onDock} label={t('appearance.dock')} />
        </div>
      </div>
    </section>
  );
}
