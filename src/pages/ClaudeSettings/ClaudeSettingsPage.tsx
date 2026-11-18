import { useState, type ChangeEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Effort, ModelId, Personality } from '@/types/agent';
import { EFFORTS, MODELS } from '@/utils/labels';
import styles from './ClaudeSettingsPage.module.css';

const MAX_CHARS = 20000;
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

/** Modelo, esforço e personalidade de um Claude. Só vale ao clicar em Salvar. */
export function ClaudeSettingsPage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const closeModal = useUiStore((s) => s.closeModal);
  const { configure, applyPersonality } = useAgentActions();

  const [model, setModel] = useState<ModelId>(agent?.config.model ?? 'sonnet');
  const [effort, setEffort] = useState<Effort>(agent?.config.effort ?? 'high');
  const [pers, setPers] = useState<Personality | null>(agent?.personality ?? null);
  const [error, setError] = useState('');

  if (!agent) return null;
  const { config } = agent;
  const effortInfo = EFFORTS.find((e) => e.id === effort) ?? EFFORTS[2];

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

  const save = () => {
    if (model !== config.model || effort !== config.effort) void configure(id, { model, effort });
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
            <div className={styles.models} role="radiogroup" aria-label="Modelo">
              {MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={m.id === model}
                  className={`${styles.model} ${m.id === model ? styles.modelOn : ''}`}
                  onClick={() => setModel(m.id)}
                >
                  <span className={styles.modelName}>{m.name}</span>
                  <span className={styles.modelDesc}>{m.desc}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Esforço</legend>
            <div className={styles.efforts} role="radiogroup" aria-label="Esforço">
              {EFFORTS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  role="radio"
                  aria-checked={e.id === effort}
                  className={`${styles.effort} ${e.id === effort ? styles.effortOn : ''}`}
                  onClick={() => setEffort(e.id)}
                >
                  {e.name}
                </button>
              ))}
            </div>
            <p className={styles.hint}>{effortInfo.hint}</p>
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
