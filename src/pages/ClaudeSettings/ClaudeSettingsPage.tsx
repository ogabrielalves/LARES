import { useEffect, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { playPreview, stopPreview } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Effort, ModelId, Personality } from '@/types/agent';
import { modelName } from '@/utils/labels';
import { voiceName, type Voice } from '@/utils/voices';
import { ModelTab } from './parts/ModelTab';
import { PersonalityTab } from './parts/PersonalityTab';
import { VoiceTab } from './parts/VoiceTab';
import styles from './ClaudeSettingsPage.module.css';

const MAX_CHARS = 20000;
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

type Tab = 'modelo' | 'voz' | 'pers';

/** Modelo, esforço, voz e personalidade de um Claude. Só vale ao clicar em Salvar. */
export function ClaudeSettingsPage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const defaultVoice = useSettingsStore((s) => s.voiceId);
  const closeModal = useUiStore((s) => s.closeModal);
  const { configure, applyPersonality } = useAgentActions();

  const [tab, setTab] = useState<Tab>('modelo');
  const [model, setModel] = useState<ModelId>(agent?.config.model ?? 'sonnet');
  const [effort, setEffort] = useState<Effort>(agent?.config.effort ?? 'high');
  const [voice, setVoiceId] = useState<string | null>(agent?.voice.voiceId ?? null);
  const [pers, setPers] = useState<Personality | null>(agent?.personality ?? null);
  const [voiceError, setVoiceError] = useState('');
  const [persError, setPersError] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => () => stopPreview(), []);

  if (!agent) return null;
  const { config } = agent;

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!isMarkdown(f)) {
      setPersError('Só arquivos .md são aceitos.');
      return;
    }
    setPersError('');
    setPers({ name: f.name, text: (await f.text()).slice(0, MAX_CHARS) });
  };

  const testVoice = async (v: Voice) => {
    if (playing === v.id) {
      stopPreview();
      return;
    }
    setVoiceError('');
    setPlaying(v.id);
    const err = await playPreview(`[excited] Olá! Eu sou o ${config.name}, com a voz ${v.name}.`, v.id);
    setPlaying((cur) => (cur === v.id ? null : cur));
    if (err) setVoiceError(err);
  };

  const save = () => {
    if (model !== config.model || effort !== config.effort) void configure(id, { model, effort });
    if (voice !== agent.voice.voiceId) setVoice(id, { voiceId: voice });
    if (pers?.text !== agent.personality?.text || pers?.name !== agent.personality?.name) void applyPersonality(id, pers);
    closeModal();
  };

  const tabs: { id: Tab; label: string; note: string }[] = [
    { id: 'modelo', label: 'Modelo', note: modelName(model) },
    { id: 'voz', label: 'Voz', note: voice === null ? 'Padrão' : voiceName(voice) },
    { id: 'pers', label: 'Personalidade', note: pers ? 'Ativa' : 'Nenhuma' },
  ];

  return (
    <ModalLayout titleId="cc-titulo" maxWidth={680} onClose={closeModal}>
      <div className={styles.shell} data-hue={config.color}>
        <div className={styles.top}>
          <Bot color={config.color} accessory={config.accessory} size={44} label={config.name} />
          <h2 id="cc-titulo" className={styles.title}>Configurações do {config.name}</h2>
          <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal} style={{ marginLeft: 'auto' }}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <div className={styles.tabs} role="tablist" aria-label="Seções">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`cc-tab-${t.id}`}
              aria-selected={t.id === tab}
              aria-controls="cc-panel"
              className={`${styles.tab} ${t.id === tab ? styles.tabOn : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className={styles.tabNote}>{t.note}</span>
            </button>
          ))}
        </div>

        <div className={styles.body} id="cc-panel" role="tabpanel" aria-labelledby={`cc-tab-${tab}`} key={tab}>
          {tab === 'modelo' && <ModelTab model={model} effort={effort} onModel={setModel} onEffort={setEffort} />}
          {tab === 'voz' && (
            <VoiceTab
              voice={voice}
              defaultVoiceName={voiceName(defaultVoice)}
              playing={playing}
              error={voiceError}
              onPick={setVoiceId}
              onTest={(v) => void testVoice(v)}
            />
          )}
          {tab === 'pers' && <PersonalityTab personality={pers} error={persError} onFile={(e) => void onFile(e)} onRemove={() => setPers(null)} />}
        </div>

        <div className={styles.footer}>
          <Button size="lg" onClick={closeModal}>Cancelar</Button>
          <Button variant="primary" size="lg" onClick={save} style={{ padding: '0 22px' }}>Salvar</Button>
        </div>
      </div>
    </ModalLayout>
  );
}
