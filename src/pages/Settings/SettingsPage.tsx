import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { errorMessage } from '@/services/agents';
import { playPreview, stopPreview } from '@/services/speaker';
import { setVoiceKey, speak, voiceKeyReady } from '@/services/voice';
import { useSettingsStore, type SpeechMode } from '@/stores/settingsStore';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { Switch } from '@/components/atoms/Switch';
import { useUiStore } from '@/stores/uiStore';
import { VOICES, type Voice } from '@/utils/voices';
import styles from './SettingsPage.module.css';

type Status = { kind: 'idle' | 'testing' | 'ok' | 'err'; text: string };

const GROUPS = [
  { title: 'Vozes masculinas', group: 'Masculinas', dot: '#3A73D9', colors: ['#3A73D9', '#2E5BB0', '#5B8FE6', '#1F4E8C'] },
  { title: 'Vozes femininas', group: 'Femininas', dot: '#D9578E', colors: ['#D9578E', '#B8406F', '#E87AA6', '#9C3460'] },
] as const;

const initials = (name: string) => name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export function SettingsPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const savedVoice = useSettingsStore((s) => s.voiceId);
  const savedMode = useSettingsStore((s) => s.speechMode);
  const savedNotify = useSettingsStore((s) => s.notifications);
  const setSavedMode = useSettingsStore((s) => s.setSpeechMode);
  const setSavedNotify = useSettingsStore((s) => s.setNotifications);
  const setSavedVoice = useSettingsStore((s) => s.setVoiceId);

  const [voice, setVoice] = useState(savedVoice);
  const [mode, setMode] = useState<SpeechMode>(savedMode);
  const [notify, setNotify] = useState(savedNotify);
  const [playing, setPlaying] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' });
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
      setStatus({ kind: 'err', text: 'Cole uma chave antes de testar' });
      return;
    }
    setStatus({ kind: 'testing', text: 'Testando conexão…' });
    try {
      await speak('Ok.', voice, key);
      setStatus({ kind: 'ok', text: 'Conectado ao Fish Audio' });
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
      closeModal();
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
      setSaving(false);
    }
  };

  const keyBorder = status.kind === 'ok' ? 'var(--ok)' : status.kind === 'err' ? 'var(--danger)' : 'var(--border)';
  const statusColor = status.kind === 'ok' ? 'var(--ok)' : status.kind === 'err' ? 'var(--danger)' : 'var(--muted)';

  return (
    <ModalLayout titleId="cfg-titulo" maxWidth={900} onClose={closeModal}>
      <div className={styles.shell}>
        <div className={styles.top}>
          <Icon name="gear" size={22} />
          <h1 id="cfg-titulo" className={styles.title}>Configurações</h1>
          <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal} style={{ marginLeft: 'auto' }}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <div className={styles.body}>
          <section aria-labelledby="sec-voz" className={styles.section}>
            <div>
              <h2 id="sec-voz" className={styles.h2}>Voz</h2>
              <p className={styles.sub}>Escolha a voz que os Claudes usam na conversa por voz.</p>
            </div>
            {GROUPS.map((g) => (
              <div key={g.group} className={styles.group}>
                <div className={styles.groupTitle}>
                  <span className={styles.groupDot} style={{ background: g.dot }} aria-hidden="true" />
                  {g.title}
                </div>
                <div className={styles.grid} role="radiogroup" aria-label={g.title}>
                  {VOICES.filter((v) => v.group === g.group).map((v, i) => {
                    const on = voice === v.id;
                    const isPlaying = playing === v.id;
                    return (
                      <div key={v.id} className={`${styles.card} ${on ? styles.cardOn : ''}`}>
                        <button type="button" role="radio" aria-checked={on} className={styles.pick} onClick={() => setVoice(v.id)}>
                          <span
                            className={styles.avatar}
                            style={{ background: `linear-gradient(145deg, ${g.colors[i % 4]}, ${g.colors[(i + 1) % 4]})` }}
                            aria-hidden="true"
                          >
                            {initials(v.name)}
                          </span>
                          <span className={styles.name}>{v.name}</span>
                          {on && <span className={styles.badge}>Selecionada</span>}
                        </button>
                        <button
                          type="button"
                          className={`${styles.test} ${isPlaying ? styles.testOn : ''}`}
                          aria-label={`Testar voz ${v.name}`}
                          onClick={() => void testVoice(v)}
                        >
                          {isPlaying ? (
                            <>
                              <span className={styles.bars} aria-hidden="true">
                                {[0, 0.15, 0.3, 0.45].map((d) => <span key={d} style={{ animationDelay: `${d}s` }} />)}
                              </span>
                              Tocando…
                            </>
                          ) : (
                            <>
                              <Icon name="play" size={14} fill="currentColor" stroke="none" />
                              Testar
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {voiceError && <p className={styles.error} role="alert">{voiceError}</p>}
            <div className={styles.prefs}>
              <div className={styles.pref}>
                <span className={styles.prefLabel}>Quando o Claude fala</span>
                <SegmentedControl
                  label="Modo de fala"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'summary', label: 'Resumo no fim' },
                    { value: 'live', label: 'Em tempo real' },
                  ]}
                />
              </div>
              <div className={styles.pref}>
                <span className={styles.prefLabel}>Notificações do sistema</span>
                <Switch checked={notify} onChange={setNotify} label="Notificações do sistema" />
              </div>
            </div>
          </section>

          <section aria-labelledby="sec-api" className={`${styles.section} ${styles.api}`}>
            <div>
              <h2 id="sec-api" className={styles.h2}>Fish Audio</h2>
              <p className={styles.sub}>
                As vozes são geradas pelo Fish Audio. Cole sua chave da API para ativar.{' '}
                <a href="https://fish.audio" target="_blank" rel="noreferrer" className={styles.link}>Pegar minha chave</a>
              </p>
            </div>
            <label htmlFor="fishkey" className={styles.keyLabel}>Chave da API (API Key)</label>
            <div className={styles.keyRow}>
              <div className={styles.keyBox} style={{ borderColor: keyBorder }}>
                <Icon name="key" size={16} style={{ color: 'var(--muted)' }} />
                <input
                  id="fishkey"
                  type={show ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value);
                    setStatus({ kind: 'idle', text: '' });
                  }}
                  placeholder={hasSavedKey ? 'Chave salva neste computador (cole outra para trocar)' : 'Cole sua chave aqui'}
                  autoComplete="off"
                  spellCheck={false}
                  className={styles.input}
                />
                <IconButton label={show ? 'Esconder chave' : 'Mostrar chave'} tone="muted" size={38} onClick={() => setShow((v) => !v)}>
                  <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
                </IconButton>
              </div>
              <Button size="lg" className={styles.testKey} onClick={() => void testKey()}>
                {status.kind === 'testing' && <span className={styles.spin} aria-hidden="true" />}
                Testar conexão
              </Button>
            </div>
            <div role="status" className={styles.status} style={{ color: statusColor }}>
              {status.kind !== 'idle' && (
                <>
                  <span className={styles.statusDot} style={{ background: statusColor }} aria-hidden="true" />
                  {status.text}
                </>
              )}
            </div>
          </section>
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
