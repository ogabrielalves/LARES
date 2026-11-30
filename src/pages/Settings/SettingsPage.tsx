import { useEffect, useState } from 'react';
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

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'aparencia', label: 'Aparência', icon: 'eye' },
  { id: 'comportamento', label: 'Comportamento', icon: 'sliders' },
  { id: 'integracoes', label: 'Integrações', icon: 'key' },
  { id: 'componentes', label: 'Componentes', icon: 'chip' },
  { id: 'cofre', label: 'Cofre', icon: 'safe' },
];

/** Configurações do app. A voz fica na configuração de cada Claude. Tudo é rascunho até clicar em Salvar. */
export function SettingsPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const saved = useSettingsStore();

  const startTab = useUiStore((s) => (s.modal?.name === 'settings' ? s.modal.tab : undefined));
  const [tab, setTab] = useState<Tab>(startTab ?? 'aparencia');
  const [mode, setMode] = useState<SpeechMode>(saved.speechMode);
  const [notify, setNotify] = useState(saved.notifications);
  const [island, setIsland] = useState(saved.island);
  const [dock, setDock] = useState(saved.dock);
  // Chave do Fish Audio: sem ela a aba Integrações ganha um aviso. As chaves são salvas nos cartões.
  const [hasSavedKey, setHasSavedKey] = useState(false);

  useEffect(() => {
    void voiceKeyReady().then(setHasSavedKey).catch(() => setHasSavedKey(false));
  }, []);

  const save = () => {
    saved.setSpeechMode(mode);
    saved.setNotifications(notify);
    saved.setIsland(island);
    saved.setDock(dock);
    closeModal();
  };

  const missingKey = !hasSavedKey;
  const compReport = useComponentsStore((s) => s.report);
  const compProblems = compReport ? summary(compReport).problems : 0;

  return (
    <ModalLayout titleId="cfg-titulo" maxWidth={880} onClose={closeModal}>
      <div className={styles.shell}>
        <div className={styles.top}>
          <h1 id="cfg-titulo" className={styles.title}>Configurações</h1>
          <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal} style={{ marginLeft: 'auto' }}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <div className={styles.main}>
          <nav className={styles.nav} aria-label="Seções">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-current={t.id === tab ? 'page' : undefined}
                className={`${styles.tab} ${t.id === tab ? styles.tabOn : ''}`}
                onClick={() => setTab(t.id)}
              >
                <Icon name={t.icon} size={18} />
                {t.label}
                {t.id === 'integracoes' && missingKey && (
                  <span className={styles.warn} title="Falta a chave da API" aria-label="Falta configurar" />
                )}
                {t.id === 'componentes' && compProblems > 0 && (
                  <span className={styles.warn} title="Há componentes com problema" aria-label="Há problemas" />
                )}
              </button>
            ))}
          </nav>

          <div className={styles.content} key={tab}>
            {tab === 'aparencia' && <DisplayTab island={island} dock={dock} onIsland={setIsland} onDock={setDock} />}
            {tab === 'comportamento' && <BehaviorTab mode={mode} notify={notify} onMode={setMode} onNotify={setNotify} />}
            {tab === 'componentes' && <ComponentsTab onGoTo={setTab} />}
            {tab === 'cofre' && <VaultTab />}
            {tab === 'integracoes' && <IntegrationsTab fishSaved={hasSavedKey} onFishSaved={() => setHasSavedKey(true)} />}
          </div>
        </div>

        <div className={styles.footer}>
          <Button size="lg" onClick={closeModal}>Cancelar</Button>
          <Button variant="primary" size="lg" onClick={save} style={{ padding: '0 22px' }}>
            Salvar
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
