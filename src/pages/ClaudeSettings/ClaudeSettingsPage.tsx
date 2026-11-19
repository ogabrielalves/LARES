import { useEffect, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Chip } from '@/components/atoms/Chip';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { playPreview, stopPreview } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { voiceFor } from '@/stores/settingsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Effort, ModelId, Personality } from '@/types/agent';
import { VOICES, voiceName } from '@/utils/voices';
import styles from './ClaudeSettingsPage.module.css';

const MAX_CHARS = 20000;
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

/** Modelo, esforço, voz e personalidade de um Claude. Só vale ao clicar em Salvar. */
export function ClaudeSettingsPage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const closeModal = useUiStore((s) => s.closeModal);
  const { configure, applyPersonality } = useAgentActions();

  const [model, setModel] = useState<ModelId>(agent?.config.model ?? 'sonnet');
  const [effort, setEffort] = useState<Effort>(agent?.config.effort ?? 'high');
  const [voice, setVoiceId] = useState<string | null>(agent?.voice.voiceId ?? null);
  const [pers, setPers] = useState<Personality | null>(agent?.personality ?? null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);

  useEffect(() => () => stopPreview(), []);

  if (!agent) return null;
  const { config } = agent;

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!isMarkdown(f)) {
      setError('Só arquivos .md são aceitos.');
      return;
    }
    setError('');
    setPers({ name: f.name, text: (await f.text()).slice(0, MAX_CHARS) });
  };

  const hear = async () => {
    if (playing) {
      stopPreview();
      return;
    }
    const v = voiceFor(voice);
    setPlaying(true);
    const err = await playPreview(`[excited] Olá! Eu sou o ${config.name}, com a voz ${voiceName(v)}.`, v);
    setPlaying(false);
    if (err) setError(err);
  };

  const save = () => {
    if (model !== config.model || effort !== config.effort) void configure(id, { model, effort });
    if (voice !== agent.voice.voiceId) setVoice(id, { voiceId: voice });
    if (pers?.text !== agent.personality?.text || pers?.name !== agent.personality?.name) void applyPersonality(id, pers);
    closeModal();
  };

  return (
    <ModalLayout titleId="cc-titulo" maxWidth={640} onClose={closeModal}>
      <div className={styles.shell} data-hue={config.color}>
        <div className={styles.top}>
          <Bot color={config.color} accessory={config.accessory} size={44} label={config.name} />
          <h2 id="cc-titulo" className={styles.title}>Configurações do {config.name}</h2>
          <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal} style={{ marginLeft: 'auto' }}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <div className={styles.body}>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Modelo</legend>
            <ModelPicker value={model} onChange={setModel} />
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Esforço</legend>
            <EffortPicker value={effort} onChange={setEffort} />
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Voz</legend>
            <div className={styles.voices} role="radiogroup" aria-label="Voz deste Claude">
              <Chip selected={voice === null} onSelect={() => setVoiceId(null)}>Padrão</Chip>
              {VOICES.map((v) => (
                <Chip key={v.id} selected={voice === v.id} onSelect={() => setVoiceId(v.id)}>{v.name}</Chip>
              ))}
              <Button size="sm" onClick={() => void hear()} icon={<Icon name="play" size={13} fill="currentColor" stroke="none" />}>
                {playing ? 'Parar' : 'Ouvir'}
              </Button>
            </div>
          </fieldset>

          <div className={styles.pers}>
            <div className={styles.legend}>
              <Icon name="sparkles" size={14} fill="currentColor" stroke="none" style={{ marginRight: 6 }} />
              Personalidade
            </div>
            {pers ? (
              <div className={styles.persRow}>
                <span className={styles.md}>MD</span>
                <span className={styles.persName}>{pers.name}</span>
                <label className={styles.swap}>
                  Trocar
                  <input type="file" accept=".md,.markdown,text/markdown" onChange={(e) => void onFile(e)} aria-label="Trocar arquivo de personalidade" className={styles.hiddenInput} />
                </label>
                <IconButton label="Remover personalidade" tone="danger" size={34} onClick={() => setPers(null)}>
                  <Icon name="trash" size={16} />
                </IconButton>
              </div>
            ) : (
              <label className={styles.drop}>
                <Icon name="fileUp" size={24} strokeWidth={1.8} />
                <span className={styles.dropTitle}>Subir arquivo de personalidade</span>
                <span className={styles.dropSub}>Só arquivos .md</span>
                <input type="file" accept=".md,.markdown,text/markdown" onChange={(e) => void onFile(e)} aria-label="Subir arquivo de personalidade" className={styles.hiddenInput} />
              </label>
            )}
            {error && <p className={styles.error} role="alert">{error}</p>}
          </div>
        </div>

        <div className={styles.footer}>
          <Button size="lg" onClick={closeModal}>Cancelar</Button>
          <Button variant="primary" size="lg" onClick={save} style={{ padding: '0 22px' }}>Salvar</Button>
        </div>
      </div>
    </ModalLayout>
  );
}
