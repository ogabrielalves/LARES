import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { CharacterImg } from '@/components/atoms/CharacterImg';
import { EngineIcon, engineName } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { OpencodeModelPicker } from '@/components/molecules/OpencodeModelPicker';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { enginesStatus, errorMessage, pickFolder } from '@/services/agents';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS, deepseekEffort, deepseekModelName } from '@/services/deepseek';
import { OPENCODE_DEFAULT, opencodeModelName } from '@/services/opencode';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import type { DeepseekModelId, Effort, Engine, EnginesStatus, ModelId, PermissionMode } from '@/types/agent';
import { CHARACTERS, MODES, avatarBlinkSrc, avatarSrc, characterOf, effortName, folderName, modeLabel, modelName } from '@/utils/labels';
import { BLANK, TEMPLATES, instructionsFrom } from './templates';
import styles from './NewAgentPage.module.css';

const STEPS = ['Começar', 'Identidade', 'Cérebro', 'Trabalho'];
const LAST = STEPS.length;
const DESC_MAX = 400;
const ENGINES: Engine[] = ['claude', 'deepseek', 'opencode'];

/** Novo agente em 4 etapas: modelo pronto, identidade, cérebro e trabalho. */
export function NewAgentPage() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openAgents = useUiStore((s) => s.openAgents);
  const openConversation = useUiStore((s) => s.openConversation);
  const agents = useAgentsStore((s) => s.agents);
  const { create, applyInstructions } = useAgentActions();

  const [freeAvatar] = useState(() => {
    const used = Object.values(agents).map((a) => a.config.accessory);
    return (CHARACTERS.find((c) => !used.includes(c.id)) ?? CHARACTERS[0]).id;
  });

  const [step, setStep] = useState(1);
  const [tpl, setTpl] = useState(BLANK);
  const [accessory, setAccessory] = useState(freeAvatar);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [engines, setEngines] = useState<EnginesStatus | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [model, setModel] = useState<ModelId>('sonnet');
  const [dsModel, setDsModel] = useState<DeepseekModelId>('deepseek-flash');
  const [ocModel, setOcModel] = useState<string>(OPENCODE_DEFAULT);
  const [effort, setEffort] = useState<Effort>('high');
  const [mode, setMode] = useState<PermissionMode>('ask');
  const [project, setProject] = useState<string | null>(null);
  const [noFolder, setNoFolder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdId, setCreatedId] = useState<string | null>(null);

  // Claude e DeepSeek rodam no Claude Code; o OpenCode é outro programa.
  useEffect(() => {
    void enginesStatus()
      .then(setEngines)
      .catch(() => setEngines({ claude: false, deepseekKey: false, opencode: false }));
  }, []);

  const character = characterOf(accessory) ?? CHARACTERS[0];
  const color = character.color;
  const template = TEMPLATES.find((t) => t.id === tpl) ?? TEMPLATES[0];
  const finalName = name.trim() || character.name;
  const isDs = engine === 'deepseek';
  const isOc = engine === 'opencode';
  const effortNow = isDs ? deepseekEffort(effort) : effort;
  /** O que falta para criar com este programa (`null`: nada). */
  const blocker = (e: Engine): string | null => {
    if (!engines) return 'Procurando…';
    if (e === 'opencode') return engines.opencode ? null : 'O OpenCode não está instalado';
    if (!engines.claude) return 'O Claude Code não está instalado';
    if (e === 'deepseek' && !engines.deepseekKey) return 'Falta a chave da DeepSeek';
    return null;
  };
  const engineBlock = engine ? blocker(engine) : 'Escolha o programa';
  const missing = (step === 3 && !!engineBlock) || (step === 4 && !project && !noFolder);
  const missingText = step === 3 ? (engineBlock ?? '') : 'Escolha uma pasta ou "Sem pasta"';
  const engineDesc = (e: Engine): string => {
    const block = blocker(e);
    if (e === 'claude') return block ?? 'Cota da assinatura (ou API).';
    if (e === 'deepseek') return block === 'Falta a chave da DeepSeek' ? 'Falta a chave: cole em Configurações › Integrações.' : (block ?? 'Saldo pré-pago da sua chave.');
    return block ? 'Não instalado: veja opencode.ai.' : 'Vários modelos, de vários provedores.';
  };
  const chosenModel = isOc ? ocModel : isDs ? dsModel : model;
  const chosenModelName = isOc ? opencodeModelName(ocModel) : isDs ? deepseekModelName(dsModel) : modelName(model);

  const pickTemplate = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
    setTpl(t.id);
    setTitle(t.title);
    setDescription(t.description);
    setAccessory(t.avatar || freeAvatar);
    setMode(t.mode);
    setModel(t.model);
    setEffort(t.effort);
  };

  const choose = async () => {
    const picked = await pickFolder();
    if (picked) {
      setProject(picked);
      setNoFolder(false);
    }
  };

  const submit = async () => {
    if (missing || busy || !engine) return;
    setBusy(true);
    setError('');
    try {
      const id = await create({
        engine,
        name: finalName,
        title: title.trim(),
        description: description.trim(),
        projectPath: project ?? '',
        color,
        accessory,
        permissionMode: mode,
        model: chosenModel,
        effort: effortNow,
        screenControl: false,
      });
      const text = instructionsFrom(finalName, title, description);
      if (text) await applyInstructions(id, { name: 'Descrição do agente', text });
      setCreatedId(id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (missing) return;
    if (step < LAST) setStep(step + 1);
    else void submit();
  };

  const modelText = `${chosenModelName} · ${effortName(effortNow).toLowerCase()}`;
  const folderText = noFolder ? 'sem pasta' : project ? folderName(project) : '';

  if (createdId) {
    return (
      <ModalLayout titleId="ok-titulo" maxWidth={460} radius={22} onClose={closeModal}>
        <div className={styles.done} data-hue={color}>
          <Bot color={color} accessory={accessory} size={104} bob label={finalName} />
          <h2 id="ok-titulo" className={styles.doneTitle}>{finalName} está pronto</h2>
          <p className={styles.doneLine}>
            {tpl === BLANK ? 'Agente em branco' : template.name} · {engine && engineName(engine)} {chosenModelName}
            {folderText && ` · ${folderText}`}
          </p>
          <div className={styles.doneActions}>
            <Button size="lg" onClick={() => { closeModal(); openAgents(createdId); }}>Ver agentes</Button>
            <Button variant="primary" size="lg" onClick={() => { closeModal(); openConversation(createdId); }}>Abrir conversa</Button>
          </div>
        </div>
      </ModalLayout>
    );
  }

  return (
    <ModalLayout titleId="na-titulo" maxWidth={1000} radius={22} onClose={closeModal}>
      <div className={styles.shell}>
        <div className={styles.top}>
          <h1 id="na-titulo" className={styles.title}>Novo agente</h1>
          <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>

        <nav aria-label="Etapas" className={styles.steps}>
          {STEPS.map((label, i) => {
            const n = i + 1;
            const cur = n === step;
            const done = n < step;
            return (
              <button
                key={label}
                type="button"
                className={`${styles.step} ${cur ? styles.stepCur : ''} ${done ? styles.stepDone : ''}`}
                aria-current={cur ? 'step' : undefined}
                disabled={!done}
                onClick={() => done && setStep(n)}
              >
                <span className={styles.dot}>{done ? <Icon name="check" size={14} strokeWidth={2.6} /> : n}</span>
                <span className={styles.stepName}>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className={styles.body}>
          {step === 1 && (
            <section className={styles.pane} aria-label="Começar">
              <div>
                <h2 className={styles.h2}>Por onde começar?</h2>
                <p className={styles.sub}>Escolha um modelo pronto ou comece em branco. Tudo pode ser ajustado nas próximas etapas.</p>
              </div>
              <div role="radiogroup" aria-label="Modelos de agente" className={styles.grid2}>
                {TEMPLATES.map((t) => {
                  const on = t.id === tpl;
                  const ch = characterOf(t.avatar || freeAvatar) ?? CHARACTERS[0];
                  return (
                    <button key={t.id} type="button" role="radio" aria-checked={on} className={`${styles.card} ${on ? styles.cardOn : ''}`} onClick={() => pickTemplate(t.id)}>
                      {t.id === BLANK ? (
                        <span className={styles.blank} aria-hidden="true"><Icon name="plus" size={20} /></span>
                      ) : (
                        <Bot color={ch.color} accessory={ch.id} size={52} round label="" />
                      )}
                      <span className={styles.cardText}>
                        <span className={styles.cardName}>{t.name}</span>
                        <span className={styles.cardDesc}>{t.short}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {step === 2 && (
            <section className={styles.pane} aria-label="Identidade">
              <div>
                <h2 className={styles.h2}>Quem é o agente?</h2>
                <p className={styles.sub}>Dê um nome, um título e conte o que ele faz.</p>
              </div>
              <div className={styles.identity} data-hue={color}>
                <Bot color={color} accessory={accessory} size={120} bob label="Avatar do agente" />
                <div className={styles.identityFields}>
                  <div className={styles.field}>
                    <label htmlFor="na-nome" className={styles.label}>Nome</label>
                    <input id="na-nome" className={`${styles.input} selectable`} value={name} maxLength={24} placeholder={character.name} onChange={(e) => setName(e.target.value)} autoFocus />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="na-titulo-f" className={styles.label}>Título</label>
                    <input id="na-titulo-f" className={`${styles.input} selectable`} value={title} maxLength={60} placeholder="Descreva o que seu agente faz" onChange={(e) => setTitle(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <label htmlFor="na-desc" className={styles.label}>Descrição</label>
                  <span className={styles.counter}>{description.length} / {DESC_MAX}</span>
                </div>
                <textarea id="na-desc" className={`${styles.textarea} selectable`} rows={5} maxLength={DESC_MAX} value={description} placeholder="Conte o que ele faz, como deve falar e o que deve evitar." onChange={(e) => setDescription(e.target.value)} />
                <span className={styles.hint}>A descrição vira a base das instruções do agente. Você pode mudar depois.</span>
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Avatar</span>
                <div role="radiogroup" aria-label="Avatar" className={styles.avatars}>
                  {CHARACTERS.map(({ id: n, name: who, color: c }) => (
                    <button key={n} type="button" role="radio" aria-checked={n === accessory} aria-label={who} title={who} className={`${styles.avatarBtn} ${n === accessory ? styles.avatarOn : ''}`} onClick={() => setAccessory(n)}>
                      <CharacterImg src={avatarSrc(n, c)} blinkSrc={avatarBlinkSrc(n, c)} />
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className={styles.pane} aria-label="Cérebro">
              <div>
                <h2 className={styles.h2}>Cérebro</h2>
                <p className={styles.sub}>Qual programa e qual modelo vão pensar por ele.</p>
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Programa</span>
                {engines === null ? (
                  <p className={styles.sub}>Procurando…</p>
                ) : !engines.claude && !engines.opencode ? (
                  <p className={styles.error} role="alert">Nenhum programa instalado. Instale o Claude Code ou o OpenCode e abra esta tela de novo.</p>
                ) : (
                  <div role="radiogroup" aria-label="Programa" className={styles.grid3}>
                    {ENGINES.map((e) => (
                      <button key={e} type="button" role="radio" aria-checked={engine === e} className={`${styles.card} ${styles.cardTall} ${engine === e ? styles.cardOn : ''}`} onClick={() => setEngine(e)}>
                        <span className={styles.logo}><EngineIcon engine={e} size={e === 'opencode' ? 24 : 26} /></span>
                        <span className={styles.cardText}>
                          <span className={styles.cardName}>{engineName(e)}</span>
                          <span className={styles.cardDesc}>{engineDesc(e)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {engine && (
                <div className={styles.reveal}>
                  {isOc ? (
                    <OpencodeModelPicker value={ocModel} onChange={setOcModel} />
                  ) : (
                    <div className={styles.field}>
                      <span className={styles.label}>Modelo</span>
                      {isDs ? <ModelPicker value={dsModel} onChange={setDsModel} options={DEEPSEEK_MODELS} /> : <ModelPicker value={model} onChange={setModel} />}
                    </div>
                  )}
                  <div className={styles.field}>
                    <span className={styles.label}>Esforço</span>
                    {isDs ? <EffortPicker value={effortNow} onChange={setEffort} levels={DEEPSEEK_EFFORTS} /> : <EffortPicker value={effort} onChange={setEffort} />}
                  </div>
                </div>
              )}
            </section>
          )}

          {step === 4 && (
            <section className={styles.pane} aria-label="Trabalho">
              <div>
                <h2 className={styles.h2}>Trabalho</h2>
                <p className={styles.sub}>Como ele trabalha e em qual pasta.</p>
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Modo</span>
                <div role="radiogroup" aria-label="Modo" className={styles.grid2}>
                  {MODES.map((m) => (
                    <button key={m.id} type="button" role="radio" aria-checked={m.id === mode} className={`${styles.card} ${m.id === mode ? styles.cardOn : ''}`} onClick={() => setMode(m.id)}>
                      <span className={styles.glyph} aria-hidden="true">{m.glyph}</span>
                      <span className={styles.cardText}>
                        <span className={styles.cardName}>{m.label}</span>
                        <span className={styles.cardDesc}>{m.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Pasta do projeto</span>
                <div className={styles.grid2}>
                  <button type="button" className={`${styles.card} ${styles.cardTall} ${project ? styles.cardOn : ''}`} onClick={() => void choose()}>
                    <span className={styles.logo} aria-hidden="true"><Icon name="folder" size={20} /></span>
                    <span className={styles.cardText}>
                      <span className={`${styles.cardName} ${project ? styles.mono : ''}`}>{project ? folderName(project) : 'Escolher pasta…'}</span>
                      <span className={`${styles.cardDesc} ${styles.ellipsis}`} title={project ?? undefined}>{project ?? 'Abre o seletor de pastas'}</span>
                    </span>
                  </button>
                  <button type="button" className={`${styles.card} ${styles.cardTall} ${noFolder ? styles.cardOn : ''}`} onClick={() => { setNoFolder(true); setProject(null); }}>
                    <span className={styles.logo} aria-hidden="true"><Icon name="folderOff" size={20} /></span>
                    <span className={styles.cardText}>
                      <span className={styles.cardName}>Sem pasta</span>
                      <span className={styles.cardDesc}>Perguntas e ajustes no PC, na sua pasta de usuário.</span>
                    </span>
                  </button>
                </div>
              </div>
              <div className={styles.summary} data-hue={color}>
                <Bot color={color} accessory={accessory} size={56} label="" />
                <div className={styles.summaryText}>
                  <div className={styles.summaryName}>{finalName}</div>
                  <div className={styles.cardDesc}>{title.trim() || template.short}</div>
                </div>
                <div className={styles.pills}>
                  {engine && <span className={styles.pill}><EngineIcon engine={engine} size={12} /> {modelText}</span>}
                  <span className={styles.pill}>{modeLabel(mode)}</span>
                  {folderText && <span className={styles.pill}>{folderText}</span>}
                </div>
              </div>
              {error && <p className={styles.error} role="alert">{error}</p>}
            </section>
          )}
        </div>

        <div className={styles.footer}>
          <span className={styles.stepCount}>Etapa {step} de {LAST}</span>
          <div className={styles.actions}>
            {missing && <span className={styles.missing}>{missingText}</span>}
            {step === 1 ? <Button size="lg" onClick={closeModal}>Cancelar</Button> : <Button size="lg" onClick={() => setStep(step - 1)}>Voltar</Button>}
            <Button variant="primary" size="lg" disabled={missing || busy} onClick={next} style={{ padding: '0 24px' }}>
              {step < LAST ? 'Continuar' : busy ? 'Criando…' : 'Criar agente'}
            </Button>
          </div>
        </div>
      </div>
    </ModalLayout>
  );
}
