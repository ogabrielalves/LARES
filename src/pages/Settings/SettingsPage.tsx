import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { errorMessage } from '@/services/agents';
import { setVoiceKey, speak, voiceKeyReady } from '@/services/voice';
import { deepseekBalance, deepseekKeyReady, formatBalance, openDeepseekSite, setDeepseekKey, testDeepseek } from '@/services/deepseek';
import { DeepseekCard } from './parts/DeepseekCard';
import { useSettingsStore, type SpeechMode } from '@/stores/settingsStore';
import { useUiStore, type SettingsTab } from '@/stores/uiStore';
import { DEFAULT_VOICE_ID } from '@/utils/voices';
import { DisplayTab } from './parts/DisplayTab';
import { BehaviorTab } from './parts/BehaviorTab';
import { IntegrationsTab, type KeyStatus } from './parts/IntegrationsTab';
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
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [status, setStatus] = useState<KeyStatus>({ kind: 'idle', text: '' });
  const [saving, setSaving] = useState(false);
  // DeepSeek
  const [dsKey, setDsKey] = useState('');
  const [dsShow, setDsShow] = useState(false);
  const [dsHasKey, setDsHasKey] = useState(false);
  const [dsStatus, setDsStatus] = useState<KeyStatus>({ kind: 'idle', text: '' });
  const [dsBalance, setDsBalance] = useState<string | null>(null);

  useEffect(() => {
    void voiceKeyReady().then(setHasSavedKey).catch(() => setHasSavedKey(false));
    void deepseekKeyReady()
      .then((has) => {
        setDsHasKey(has);
        if (has) void deepseekBalance().then((b) => setDsBalance(formatBalance(b))).catch(() => undefined);
      })
      .catch(() => setDsHasKey(false));
  }, []);

  const testDs = async () => {
    if (!dsKey.trim() && !dsHasKey) {
      setDsStatus({ kind: 'err', text: 'Cole uma chave antes de testar.' });
      return;
    }
    setDsStatus({ kind: 'testing', text: 'Testando conexão…' });
    try {
      const answer = await testDeepseek(dsKey);
      setDsStatus({ kind: 'ok', text: `Conexão funcionando. ${answer}` });
    } catch (e) {
      setDsStatus({ kind: 'err', text: errorMessage(e) });
    }
  };
  const testKey = async () => {
    if (!key.trim() && !hasSavedKey) {
      setStatus({ kind: 'err', text: 'Cole uma chave antes de testar.' });
      return;
    }
    setStatus({ kind: 'testing', text: 'Testando conexão…' });
    try {
      await speak('Ok.', DEFAULT_VOICE_ID, key);
      setStatus({ kind: 'ok', text: 'Conexão funcionando.' });
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      if (key.trim()) await setVoiceKey(key);
      if (dsKey.trim()) await setDeepseekKey(dsKey);
      saved.setSpeechMode(mode);
      saved.setNotifications(notify);
      saved.setIsland(island);
      saved.setDock(dock);
      closeModal();
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
      setTab('integracoes');
      setSaving(false);
    }
  };

  const missingKey = !hasSavedKey && status.kind !== 'ok';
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
            {tab === 'integracoes' && (
              <IntegrationsTab
                keyValue={key}
                show={show}
                hasSavedKey={hasSavedKey}
                status={status}
                onKey={(v) => {
                  setKey(v);
                  setStatus({ kind: 'idle', text: '' });
                }}
                onToggleShow={() => setShow((v) => !v)}
                onTest={() => void testKey()}
              >
                <DeepseekCard
                  keyValue={dsKey}
                  show={dsShow}
                  hasSavedKey={dsHasKey}
                  status={dsStatus}
                  balance={dsBalance}
                  onKey={(v) => {
                    setDsKey(v);
                    setDsStatus({ kind: 'idle', text: '' });
                  }}
                  onToggleShow={() => setDsShow((v) => !v)}
                  onTest={() => void testDs()}
                  onSite={() => void openDeepseekSite().catch(() => undefined)}
                />
              </IntegrationsTab>
            )}
          </div>
        </div>

        <div className={styles.footer}>
          <Button size="lg" onClick={closeModal}>Cancelar</Button>
          <Button variant="primary" size="lg" disabled={saving} onClick={() => void save()} style={{ padding: '0 22px' }}>
            Salvar
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
