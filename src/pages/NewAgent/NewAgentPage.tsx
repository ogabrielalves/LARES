import { useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Chip } from '@/components/atoms/Chip';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { errorMessage, pickFolder } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { Accessory, AgentColor, Effort, ModelId, PermissionMode } from '@/types/agent';
import { ACCESSORIES, COLORS, MODES, effortName, folderName, modeLabel, modelName } from '@/utils/labels';
import styles from './NewAgentPage.module.css';

const STEPS = ['Nome e modo', 'Projeto', 'Visual e modelo'];

/** Primeiro "Claude N" livre. */
function nextName(names: string[]): string {
  let n = 1;
  while (names.includes(`Claude ${n}`)) n++;
  return `Claude ${n}`;
}

export function NewAgentPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openConversation = useUiStore((s) => s.openConversation);
  const agents = useAgentsStore((s) => s.agents);
  const existing = Object.values(agents).map((a) => ({ name: a.config.name, color: a.config.color }));
  const { create } = useAgentActions();

  const [step, setStep] = useState(1);
  const [name, setName] = useState(() => nextName(existing.map((e) => e.name)));
  const [mode, setMode] = useState<PermissionMode>('ask');
  const [project, setProject] = useState<string | null>(null);
  const [color, setColor] = useState<AgentColor>(() => COLORS.find((c) => !existing.some((e) => e.color === c.id))?.id ?? 'turquesa');
  const [accessory, setAccessory] = useState<Accessory>('nenhum');
  const [model, setModel] = useState<ModelId>('sonnet');
  const [effort, setEffort] = useState<Effort>('high');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const nameOk = name.trim().length > 0;
  const nextDisabled = (step === 1 && !nameOk) || (step === 2 && !project);

  const choose = async () => {
    const picked = await pickFolder();
    if (picked) setProject(picked);
  };

  const submit = async () => {
    if (!project || busy) return;
    setBusy(true);
    setError('');
    try {
      const id = await create({ name: name.trim(), projectPath: project, color, accessory, permissionMode: mode, model, effort });
      closeModal();
      openConversation(id);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <ModalLayout titleId="novo-titulo" maxWidth={820} onClose={closeModal}>
      <div className={styles.top}>
        <h1 id="novo-titulo" className={styles.title}>Novo Claude</h1>
        <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal}>
          <Icon name="close" size={18} />
        </IconButton>
      </div>

      <ol className={styles.steps}>
        {STEPS.map((label, i) => {
          const n = i + 1;
          const done = n < step;
          const cur = n === step;
          return (
            <li key={label} className={styles.stepItem} style={{ flex: n < 3 ? '1 1 auto' : '0 0 auto' }}>
              <span className={`${styles.dot} ${done || cur ? styles.dotOn : ''}`}>{done ? <Icon name="check" size={14} strokeWidth={2.6} /> : n}</span>
              <span className={`${styles.stepLabel} ${cur ? styles.stepCur : ''} ${!cur && !done ? styles.stepOff : ''}`}>{label}</span>
              {n < 3 && <span className={`${styles.line} ${done ? styles.lineOn : ''}`} aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      <div className={styles.body}>
        <div className={styles.preview} data-hue={color}>
          <Bot color={color} accessory={accessory} size={180} bob label="Prévia do novo Claude" />
          <div className={styles.previewName}>{name || 'Sem nome'}</div>
          <div className={styles.tags}>
            <span className={styles.tag}>{modeLabel(mode)}</span>
            <span className={styles.tag}>{modelName(model)} · {effortName(effort)}</span>
            <span className={`${styles.tag} ${styles.tagMono}`}>
              <Icon name="folder" size={13} />
              {project ? folderName(project) : 'sem projeto'}
            </span>
          </div>
        </div>

        <div className={styles.form}>
          {step === 1 && (
            <div className={styles.pane}>
              <div className={styles.field}>
                <label htmlFor="nome" className={styles.label}>Nome</label>
                <input id="nome" type="text" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} className={`${styles.input} selectable`} autoFocus />
              </div>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Modo</legend>
                <div className={styles.modes}>
                  {MODES.map((m) => (
                    <button key={m.id} type="button" aria-pressed={m.id === mode} onClick={() => setMode(m.id)} className={`${styles.mode} ${m.id === mode ? styles.modeOn : ''}`}>
                      <span className={styles.glyph} aria-hidden="true">{m.glyph}</span>
                      <span className={styles.modeText}>
                        <span className={styles.modeLabel}>{m.label}</span>
                        <span className={styles.modeDesc}>{m.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {step === 2 && (
            <div className={styles.pane}>
              <div>
                <h2 className={styles.h2}>Em qual projeto ele vai trabalhar?</h2>
                <p className={styles.sub}>Escolha a pasta do projeto no seu computador.</p>
              </div>
              {project ? (
                <div className={styles.picked}>
                  <span className={styles.folderIcon}><Icon name="folder" size={22} fill="#5B9BF0" stroke="#3A73D9" strokeWidth={1.5} /></span>
                  <div className={styles.pickedText}>
                    <div className={styles.pickedName}>{folderName(project)}</div>
                    <div className={`${styles.pickedPath} selectable`}>{project}</div>
                  </div>
                  <Button onClick={() => void choose()}>Trocar</Button>
                </div>
              ) : (
                <button type="button" className={styles.dropzone} onClick={() => void choose()}>
                  <Icon name="folderPlus" size={34} strokeWidth={1.6} />
                  <span className={styles.dropTitle}>Escolher pasta…</span>
                  <span className={styles.sub}>Abre o seletor de pastas</span>
                </button>
              )}
            </div>
          )}

          {step === 3 && (
            <div className={styles.pane}>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Cor</legend>
                <div className={styles.colors}>
                  {COLORS.map((c) => (
                    <button key={c.id} type="button" aria-label={c.label} aria-pressed={c.id === color} onClick={() => setColor(c.id)} className={styles.swatch} style={{ background: c.hex, borderColor: c.id === color ? 'var(--text)' : 'transparent' }} />
                  ))}
                </div>
              </fieldset>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Acessório</legend>
                <div className={styles.accs}>
                  {ACCESSORIES.map((a) => (
                    <Chip key={a.id} selected={a.id === accessory} onSelect={() => setAccessory(a.id)} style={{ height: 40, padding: '0 16px' }}>
                      {a.label}
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Modelo</legend>
                <ModelPicker value={model} onChange={setModel} />
              </fieldset>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Esforço</legend>
                <EffortPicker value={effort} onChange={setEffort} />
              </fieldset>
              {error && <p className={styles.error} role="alert">{error}</p>}
            </div>
          )}
        </div>
      </div>

      <div className={styles.footer}>
        <span className={styles.stepCount}>Etapa {step} de 3</span>
        <div className={styles.actions}>
          {step === 1 && <Button size="lg" onClick={closeModal}>Cancelar</Button>}
          {step > 1 && <Button size="lg" onClick={() => setStep(step - 1)}>Voltar</Button>}
          {step < 3 && (
            <Button variant="primary" size="lg" disabled={nextDisabled} onClick={() => setStep(step + 1)} iconAfter={<Icon name="arrowRight" size={16} />}>
              Continuar
            </Button>
          )}
          {step === 3 && (
            <Button variant="primary" size="lg" disabled={busy} onClick={() => void submit()} icon={<Icon name="plus" size={16} strokeWidth={2.2} />}>
              {busy ? 'Criando…' : 'Criar Claude'}
            </Button>
          )}
        </div>
      </div>
    </ModalLayout>
  );
}
