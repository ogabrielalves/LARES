import { useEffect, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { playPreview, stopPreview } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { voiceFor } from '@/stores/settingsStore';
import { useUiStore } from '@/stores/uiStore';
import type { DeepseekModelId, Effort, ModelId, Personality } from '@/types/agent';
import { effortName, modelName } from '@/utils/labels';
import { voiceName, type Voice } from '@/utils/voices';
import { ModelTab } from './parts/ModelTab';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS, deepseekEffort, deepseekModelName, isDeepseekModel } from '@/services/deepseek';
import { GeneralTab } from './parts/GeneralTab';
import { PermissionsTab } from './parts/PermissionsTab';
import { PersonalityTab } from './parts/PersonalityTab';
import { VoiceTab } from './parts/VoiceTab';
import styles from './ClaudeSettingsPage.module.css';

const MAX_CHARS = 20000;
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

type Tab = 'geral' | 'modelo' | 'voz' | 'pers' | 'perm';

/** Configurações do agente (Claude ou DeepSeek). Permissões valem na hora; modelo, voz e personalidade só ao clicar em Salvar. */
export function ClaudeSettingsPage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const closeModal = useUiStore((s) => s.closeModal);
  const { configure, applyPersonality } = useAgentActions();

  const [tab, setTab] = useState<Tab>('geral');
  const isDs = agent?.config.engine === 'deepseek';
  const [model, setModel] = useState<ModelId>(!isDs && agent && !isDeepseekModel(agent.config.model) ? agent.config.model : 'sonnet');
  const [dsModel, setDsModel] = useState<DeepseekModelId>(isDs && agent && isDeepseekModel(agent.config.model) ? agent.config.model : 'deepseek-flash');
  const [effort, setEffort] = useState<Effort>(isDs ? deepseekEffort(agent?.config.effort ?? 'high') : (agent?.config.effort ?? 'high'));
  const [voice, setVoiceId] = useState<string>(voiceFor(agent?.voice.voiceId));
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
    if (isDs) {
      if (dsModel !== config.model || effort !== config.effort) void configure(id, { model: dsModel, effort });
    } else if (model !== config.model || effort !== config.effort) void configure(id, { model, effort });
    if (voice !== agent.voice.voiceId) setVoice(id, { voiceId: voice });
    if (pers?.text !== agent.personality?.text || pers?.name !== agent.personality?.name) void applyPersonality(id, pers);
    closeModal();
  };

  const modelLabel = `${isDs ? deepseekModelName(dsModel) : modelName(model)} · esforço ${effortName(effort)}`;
  const tabs: { id: Tab; label: string; note: string }[] = [
    { id: 'geral', label: 'Geral', note: '' },
    { id: 'modelo', label: 'Modelo', note: isDs ? deepseekModelName(dsModel) : modelName(model) },
    { id: 'voz', label: 'Voz', note: voiceName(voice) },
    { id: 'pers', label: 'Personalidade', note: pers ? 'Ativa' : 'Nenhuma' },
    { id: 'perm', label: 'Permissões', note: '' },
  ];

  return (
    <ModalLayout titleId="cc-titulo" maxWidth={720} onClose={closeModal}>
      <div className={styles.shell} data-hue={config.color}>
        <div className={styles.top}>
          <Bot color={config.color} accessory={config.accessory} size={44} round label={config.name} />
          <div className={styles.titleBox}>
            <h2 id="cc-titulo" className={styles.title}>{config.name}</h2>
            <div className={styles.subtitle}>Configurações do agente</div>
          </div>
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
              {t.note && <span className={styles.tabNote}>{t.note}</span>}
            </button>
          ))}
        </div>

        <div className={styles.body} id="cc-panel" role="tabpanel" aria-labelledby={`cc-tab-${tab}`} key={tab}>
          {tab === 'geral' && <GeneralTab agent={agent} modelLabel={modelLabel} />}
          {tab === 'modelo' &&
            (isDs ? (
              <ModelTab model={dsModel} effort={effort} onModel={setDsModel} onEffort={setEffort} options={DEEPSEEK_MODELS} levels={DEEPSEEK_EFFORTS} />
            ) : (
              <ModelTab model={model} effort={effort} onModel={setModel} onEffort={setEffort} />
            ))}
          {tab === 'voz' && (
            <VoiceTab
              voice={voice}
              playing={playing}
              error={voiceError}
              onPick={setVoiceId}
              onTest={(v) => void testVoice(v)}
            />
          )}
          {tab === 'perm' && <PermissionsTab agent={agent} />}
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
