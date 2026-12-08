import { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { useLangStore, useT, type Key, type Lang } from '@/i18n';
import { Button } from '@/components/atoms/Button';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { voiceKeyReady } from '@/services/voice';
import { useSettingsStore, type SpeechMode } from '@/stores/settingsStore';
import { useUiStore, type SettingsTab } from '@/stores/uiStore';
import { DisplayTab } from './parts/DisplayTab';
import { BehaviorTab } from './parts/BehaviorTab';
import { IntegrationsTab } from './parts/IntegrationsTab';
import { ComponentsTab } from './parts/components/ComponentsTab';
import { summary } from './parts/components/logic';
import { VaultTab } from './parts/vault/VaultTab';
import { useComponentsStore } from '@/stores/componentsStore';
import styles from './SettingsPage.module.css';

type Tab = SettingsTab;

const TABS: { id: Tab; label: Key; icon: IconName }[] = [
  { id: 'aparencia', label: 'settings.tab.appearance', icon: 'eye' },
  { id: 'comportamento', label: 'settings.tab.behavior', icon: 'sliders' },
  { id: 'integracoes', label: 'settings.tab.integrations', icon: 'key' },
  { id: 'componentes', label: 'settings.tab.components', icon: 'chip' },
  { id: 'cofre', label: 'settings.tab.vault', icon: 'safe' },
];

/** Configurações do app. A voz fica na configuração de cada Claude. Tudo é rascunho até clicar em Salvar. */
export function SettingsPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const t = useT();
  const saved = useSettingsStore();
  const savedLang = useLangStore((s) => s.lang);
  const setSavedLang = useLangStore((s) => s.setLang);
  const [lang, setLang] = useState<Lang>(savedLang);

  const startTab = useUiStore((s) => (s.modal?.name === 'settings' ? s.modal.tab : undefined));
  const [tab, setTab] = useState<Tab>(startTab ?? 'aparencia');
  const [mode, setMode] = useState<SpeechMode>(saved.speechMode);
  const [notify, setNotify] = useState(saved.notifications);
  const [island, setIsland] = useState(saved.island);
  const [dock, setDock] = useState(saved.dock);
  // Chave do Fish Audio: sem ela a aba Integrações ganha um aviso. As chaves são salvas nos cartões.
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [version, setVersion] = useState('');

  useEffect(() => {
    void voiceKeyReady().then(setHasSavedKey).catch(() => setHasSavedKey(false));
  }, []);

  useEffect(() => {
    void getVersion().then(setVersion).catch(() => undefined);
  }, []);

  const save = () => {
    saved.setSpeechMode(mode);
    saved.setNotifications(notify);
    saved.setIsland(island);
    saved.setDock(dock);
    setSavedLang(lang);
    closeModal();
  };

  const missingKey = !hasSavedKey;
  const compReport = useComponentsStore((s) => s.report);
  const compProblems = compReport ? summary(compReport).problems : 0;

  return (
    <ModalLayout titleId="cfg-titulo" maxWidth={880} onClose={closeModal}>
      <div className={styles.shell}>
        <div className={styles.top}>
          <h1 id="cfg-titulo" className={styles.title}>{t('settings.title')}</h1>
          <IconButton label={t('common.close')} tone="muted" size={40} onClick={closeModal} style={{ marginLeft: 'auto' }}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <div className={styles.main}>
          <nav className={styles.nav} aria-label={t('settings.sections')}>
            {TABS.map((tb) => (
              <button
                key={tb.id}
                type="button"
                aria-current={tb.id === tab ? 'page' : undefined}
                className={`${styles.tab} ${tb.id === tab ? styles.tabOn : ''}`}
                onClick={() => setTab(tb.id)}
              >
                <Icon name={tb.icon} size={18} />
                {t(tb.label)}
                {tb.id === 'integracoes' && missingKey && (
                  <span className={styles.warn} title={t('settings.warn.key')} aria-label={t('settings.warn.missing')} />
                )}
                {tb.id === 'componentes' && compProblems > 0 && (
                  <span className={styles.warn} title={t('settings.warn.components')} aria-label={t('settings.warn.problems')} />
                )}
              </button>
            ))}
          </nav>

          <div className={styles.content} key={tab}>
            {tab === 'aparencia' && <DisplayTab lang={lang} onLang={setLang} island={island} dock={dock} onIsland={setIsland} onDock={setDock} />}
            {tab === 'comportamento' && <BehaviorTab mode={mode} notify={notify} onMode={setMode} onNotify={setNotify} />}
            {tab === 'componentes' && <ComponentsTab onGoTo={setTab} />}
            {tab === 'cofre' && <VaultTab />}
            {tab === 'integracoes' && <IntegrationsTab fishSaved={hasSavedKey} onFishSaved={() => setHasSavedKey(true)} />}
          </div>
        </div>

        <div className={styles.footer}>
          {version && <span className={styles.version}>LARES v{version}</span>}
          <Button size="lg" onClick={closeModal}>{t('common.cancel')}</Button>
          <Button variant="primary" size="lg" onClick={save} style={{ padding: '0 22px' }}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
