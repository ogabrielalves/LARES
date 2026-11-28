import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { EngineIcon, engineName } from '@/components/atoms/EngineIcon';
import { CharacterImg } from '@/components/atoms/CharacterImg';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { enginesStatus, errorMessage, pickFolder } from '@/services/agents';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS, deepseekEffort, deepseekModelName } from '@/services/deepseek';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { DeepseekModelId, Effort, Engine, EnginesStatus, ModelId, PermissionMode } from '@/types/agent';
import { CHARACTERS, MODES, avatarBlinkSrc, avatarSrc, characterOf, effortName, folderName, modeLabel, modelName } from '@/utils/labels';
import styles from './NewAgentPage.module.css';

const STEPS = ['Programa', 'Nome e modo', 'Projeto', 'Visual e modelo'];
const LAST = STEPS.length;

export function NewAgentPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openAgents = useUiStore((s) => s.openAgents);
  const agents = useAgentsStore((s) => s.agents);
  const usedAvatars = Object.values(agents).map((a) => a.config.accessory);
  const { create } = useAgentActions();

  const [step, setStep] = useState(1);
  const [accessory, setAccessory] = useState<string>(() => (CHARACTERS.find((c) => !usedAvatars.includes(c.id)) ?? CHARACTERS[0]).id);
  const character = characterOf(accessory) ?? CHARACTERS[0];
  const color = character.color;
  const [name, setName] = useState(() => character.name);
  const [nameEdited, setNameEdited] = useState(false);
  const [mode, setMode] = useState<PermissionMode>('ask');
  const [project, setProject] = useState<string | null>(null);
  const [noFolder, setNoFolder] = useState(false);
  const [model, setModel] = useState<ModelId>('sonnet');
  const [effort, setEffort] = useState<Effort>('high');
  const [error, setError] = useState('');
  const [engines, setEngines] = useState<EnginesStatus | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [dsModel, setDsModel] = useState<DeepseekModelId>('deepseek-flash');
  const [busy, setBusy] = useState(false);

  // Claude e DeepSeek rodam no Claude Code: sem ele instalado, nenhum aparece.
  useEffect(() => {
    void enginesStatus()
      .then(setEngines)
      .catch(() => setEngines({ claude: false, deepseekKey: false }));
  }, []);

  const nameOk = name.trim().length > 0;
  const nextDisabled = (step === 1 && !engine) || (step === 2 && !nameOk) || (step === 3 && !project && !noFolder);
  /** DeepSeek só cria com a chave salva. */
  const engineReady = engine !== 'deepseek' || !!engines?.deepseekKey;

  const choose = async () => {
    const picked = await pickFolder();
    if (picked) {
      setProject(picked);
      setNoFolder(false);
    }
  };

  const submit = async () => {
    if ((!project && !noFolder) || busy || !engine || !engineReady) return;
    setBusy(true);
    setError('');
    try {
      const id = await create({
        engine,
        name: name.trim(),
        projectPath: project ?? '',
        color,
        accessory,
        permissionMode: mode,
        model: engine === 'deepseek' ? dsModel : model,
        effort: engine === 'deepseek' ? deepseekEffort(effort) : effort,
        screenControl: false,
      });
      closeModal();
      openAgents(id);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <ModalLayout titleId="novo-titulo" maxWidth={820} onClose={closeModal}>
      <div className={styles.top}>
        <h1 id="novo-titulo" className={styles.title}>Novo agente</h1>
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
            <li key={label} className={styles.stepItem} style={{ flex: n < LAST ? '1 1 auto' : '0 0 auto' }}>
              <span className={`${styles.dot} ${done || cur ? styles.dotOn : ''}`}>{done ? <Icon name="check" size={14} strokeWidth={2.6} /> : n}</span>
              <span className={`${styles.stepLabel} ${cur ? styles.stepCur : ''} ${!cur && !done ? styles.stepOff : ''}`}>{label}</span>
              {n < LAST && <span className={`${styles.line} ${done ? styles.lineOn : ''}`} aria-hidden="true" />}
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
            {engine && <span className={styles.tag}><EngineIcon engine={engine} size={12} /> {engineName(engine)}</span>}
            <span className={styles.tag}>{engine === 'deepseek' ? `${deepseekModelName(dsModel)} · ${effortName(deepseekEffort(effort))}` : `${modelName(model)} · ${effortName(effort)}`}</span>
            <span className={`${styles.tag} ${styles.tagMono}`}>
              <Icon name={noFolder ? 'folderOff' : 'folder'} size={13} />
              {noFolder ? 'sem pasta' : project ? folderName(project) : 'sem projeto'}
            </span>
          </div>
        </div>

        <div className={styles.form}>
          {step === 1 && (
            <div className={styles.pane}>
              <div>
                <h2 className={styles.h2}>Qual IA vai rodar este agente?</h2>
                <p className={styles.sub}>Os dois rodam no Claude Code instalado neste computador.</p>
              </div>
              {engines === null ? (
                <p className={styles.sub}>Procurando…</p>
              ) : !engines.claude ? (
                <p className={styles.error} role="alert">O Claude Code não está instalado. Instale o Claude Code e abra esta tela de novo.</p>
              ) : (
                <div className={styles.engines} role="radiogroup" aria-label="IA do agente">
                  {(['claude', 'deepseek'] as const).map((e) => (
                    <button key={e} type="button" role="radio" aria-checked={engine === e} className={`${styles.engine} ${engine === e ? styles.engineOn : ''}`} onClick={() => setEngine(e)}>
                      <span className={styles.engineLogo}><EngineIcon engine={e} size={34} /></span>
                      <span className={styles.engineName}>{engineName(e)}</span>
                      <span className={styles.sub}>
                        {e === 'claude'
                          ? 'Usa sua conta do Claude (assinatura ou API).'
                          : engines.deepseekKey
                            ? 'Usa a sua chave da DeepSeek (cobra do saldo dela).'
                            : 'Falta a chave: cole em Configurações › Integrações.'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {engine === 'deepseek' && engines && !engines.deepseekKey && (
                <p className={styles.error} role="alert">Para criar um agente DeepSeek, cole a chave em Configurações › Integrações › DeepSeek.</p>
              )}
            </div>
          )}

          {step === 2 && (
            <div className={styles.pane}>
              <div className={styles.field}>
                <label htmlFor="nome" className={styles.label}>Nome</label>
                <input id="nome" type="text" value={name} maxLength={24} onChange={(e) => { setName(e.target.value); setNameEdited(true); }} className={`${styles.input} selectable`} autoFocus />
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

          {step === 3 && (
            <div className={styles.pane}>
              <div>
                <h2 className={styles.h2}>Em qual projeto ele vai trabalhar?</h2>
                <p className={styles.sub}>Escolha a pasta do projeto no seu computador, ou crie ele sem pasta.</p>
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
              ) : noFolder ? (
                <div className={styles.picked}>
                  <span className={`${styles.folderIcon} ${styles.folderOff}`}><Icon name="folderOff" size={22} strokeWidth={1.8} /></span>
                  <div className={styles.pickedText}>
                    <div className={styles.pickedTitle}>Sem pasta</div>
                    <div className={styles.pickedPath}>Trabalha na sua pasta de usuário. Bom para perguntas ou arrumar algo no PC.</div>
                  </div>
                  <Button onClick={() => void choose()}>Escolher pasta</Button>
                </div>
              ) : (
                <div className={styles.options}>
                  <button type="button" className={styles.dropzone} onClick={() => void choose()}>
                    <Icon name="folderPlus" size={32} strokeWidth={1.6} />
                    <span className={styles.dropTitle}>Escolher pasta…</span>
                    <span className={styles.sub}>Ele trabalha nos arquivos do projeto</span>
                  </button>
                  <button type="button" className={`${styles.dropzone} ${styles.noFolder}`} onClick={() => setNoFolder(true)}>
                    <Icon name="folderOff" size={32} strokeWidth={1.6} />
                    <span className={styles.dropTitle}>Sem pasta</span>
                    <span className={styles.sub}>Perguntas e ajustes no PC, na sua pasta de usuário</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className={styles.pane}>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Personagem <span className={styles.hint}>· define a cor do card</span></legend>
                <div role="radiogroup" aria-label="Avatar" className={styles.avatars}>
                  {CHARACTERS.map(({ id: n, name: who }) => (
                    <button key={n} type="button" role="radio" aria-checked={n === accessory} aria-label={who} title={who} onClick={() => { setAccessory(n); if (!nameEdited) setName(who); }} className={styles.avatarBtn} style={{ borderColor: n === accessory ? 'var(--text)' : 'transparent' }}>
                      <CharacterImg src={avatarSrc(n, color)} blinkSrc={avatarBlinkSrc(n, color)} />
                    </button>
                  ))}
                </div>
              </fieldset>
              {engine === 'deepseek' ? (
                <>
                  <fieldset className={styles.fieldset}>
                    <legend className={styles.label}>Modelo</legend>
                    <ModelPicker value={dsModel} onChange={setDsModel} options={DEEPSEEK_MODELS} />
                  </fieldset>
                  <fieldset className={styles.fieldset}>
                    <legend className={styles.label}>Esforço</legend>
                    <EffortPicker value={deepseekEffort(effort)} onChange={setEffort} levels={DEEPSEEK_EFFORTS} />
                  </fieldset>
                </>
              ) : (
                <>
                  <fieldset className={styles.fieldset}>
                    <legend className={styles.label}>Modelo</legend>
                    <ModelPicker value={model} onChange={setModel} />
                  </fieldset>
                  <fieldset className={styles.fieldset}>
                    <legend className={styles.label}>Esforço</legend>
                    <EffortPicker value={effort} onChange={setEffort} />
                  </fieldset>
                </>
              )}
              {error && <p className={styles.error} role="alert">{error}</p>}
            </div>
          )}
        </div>
      </div>

      <div className={styles.footer}>
        <span className={styles.stepCount}>Etapa {step} de {LAST}</span>
        <div className={styles.actions}>
          {step === 1 && <Button size="lg" onClick={closeModal}>Cancelar</Button>}
          {step > 1 && <Button size="lg" onClick={() => setStep(step - 1)}>Voltar</Button>}
          {step < LAST && (
            <Button variant="primary" size="lg" disabled={nextDisabled} onClick={() => setStep(step + 1)} iconAfter={<Icon name="arrowRight" size={16} />}>
              Continuar
            </Button>
          )}
          {step === LAST && (
            <Button variant="primary" size="lg" disabled={busy || !engineReady} onClick={() => void submit()} icon={<Icon name="plus" size={16} strokeWidth={2.2} />}>
              {busy ? 'Criando…' : 'Criar agente'}
            </Button>
          )}
        </div>
      </div>
    </ModalLayout>
  );
}
