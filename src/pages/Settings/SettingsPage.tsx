import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { errorMessage } from '@/services/agents';
import { playPreview, stopPreview } from '@/services/speaker';
import { setVoiceKey, speak, voiceKeyReady } from '@/services/voice';
import { useSettingsStore, type SpeechMode } from '@/stores/settingsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Voice } from '@/utils/voices';
import { BehaviorTab } from './parts/BehaviorTab';
import { IntegrationsTab, type KeyStatus } from './parts/IntegrationsTab';
import { VoiceTab } from './parts/VoiceTab';
import styles from './SettingsPage.module.css';

type Tab = 'voz' | 'comportamento' | 'integracoes';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'voz', label: 'Voz', icon: 'volume' },
  { id: 'comportamento', label: 'Comportamento', icon: 'sliders' },
  { id: 'integracoes', label: 'Integrações', icon: 'key' },
];

/** Configurações do app. Tudo é rascunho até clicar em Salvar. */
export function SettingsPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const savedVoice = useSettingsStore((s) => s.voiceId);
  const savedMode = useSettingsStore((s) => s.speechMode);
  const savedNotify = useSettingsStore((s) => s.notifications);
  const setSavedVoice = useSettingsStore((s) => s.setVoiceId);
  const setSavedMode = useSettingsStore((s) => s.setSpeechMode);
  const setSavedNotify = useSettingsStore((s) => s.setNotifications);
  const savedIsland = useSettingsStore((s) => s.island);
  const setSavedIsland = useSettingsStore((s) => s.setIsland);

  const [tab, setTab] = useState<Tab>('voz');
  const [voice, setVoice] = useState(savedVoice);
  const [mode, setMode] = useState<SpeechMode>(savedMode);
  const [notify, setNotify] = useState(savedNotify);
  const [island, setIsland] = useState(savedIsland);
  const [playing, setPlaying] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [status, setStatus] = useState<KeyStatus>({ kind: 'idle', text: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void voiceKeyReady().then(setHasSavedKey).catch(() => setHasSavedKey(false));
    return () => stopPreview();
  }, []);

  const testVoice = async (v: Voice) => {
    if (playing === v.id) {
      stopPreview();
      return;
    }
    setVoiceError('');
    setPlaying(v.id);
    const err = await playPreview(`[excited] Olá! Eu sou ${v.name}. É assim que eu falo com você.`, v.id, key);
    setPlaying((cur) => (cur === v.id ? null : cur));
    if (err) setVoiceError(err);
  };

  const testKey = async () => {
    if (!key.trim() && !hasSavedKey) {
      setStatus({ kind: 'err', text: 'Cole uma chave antes de testar.' });
      return;
    }
    setStatus({ kind: 'testing', text: 'Testando conexão…' });
    try {
      await speak('Ok.', voice, key);
      setStatus({ kind: 'ok', text: 'Conexão funcionando.' });
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      if (key.trim()) await setVoiceKey(key);
      setSavedVoice(voice);
      setSavedMode(mode);
      setSavedNotify(notify);
      setSavedIsland(island);
      closeModal();
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
      setTab('integracoes');
      setSaving(false);
    }
  };

  const missingKey = !hasSavedKey && status.kind !== 'ok';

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
              </button>
            ))}
          </nav>

          <div className={styles.content} key={tab}>
            {tab === 'voz' && <VoiceTab voice={voice} playing={playing} error={voiceError} onPick={setVoice} onTest={(v) => void testVoice(v)} />}
            {tab === 'comportamento' && <BehaviorTab mode={mode} notify={notify} island={island} onMode={setMode} onNotify={setNotify} onIsland={setIsland} />}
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
              />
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
