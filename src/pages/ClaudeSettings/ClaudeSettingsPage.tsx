import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/atoms/Button';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { engineName, engineShort } from '@/components/atoms/EngineIcon';
import { IconButton } from '@/components/atoms/IconButton';
import { engineBlocker } from '@/components/molecules/EnginePicker';
import { Bot } from '@/components/organisms/Bot';
import { DrawerLayout } from '@/components/templates/DrawerLayout';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { deepseekEffort, deepseekModelName, isDeepseekModel } from '@/services/deepseek';
import { enginesStatus } from '@/services/agents';
import { memoryList, type MemoryView } from '@/services/memory';
import { opencodeModelName } from '@/services/opencode';
import { skillsList, type Skill } from '@/services/skills';
import { playPreview, stopPreview } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { useTelegramStore } from '@/stores/telegramStore';
import { voiceFor } from '@/stores/settingsStore';
import { useUiStore, type AgentSettingsTab } from '@/stores/uiStore';
import type { Agent, DeepseekModelId, Effort, Engine, EnginesStatus, Instructions, ModelId, PermissionMode, ReaderConfig } from '@/types/agent';
import { cursorModelId, cursorModelName } from '@/services/cursor';
import { effortName, isBusy, modeLabel, modelName } from '@/utils/labels';
import { DEFAULT_READER, readerModelName } from '@/utils/reader';
import { voiceName, type Voice } from '@/utils/voices';
import { GeneralTab } from './parts/GeneralTab';
import { InstructionsTab } from './parts/InstructionsTab';
import { MemoryTab } from './parts/MemoryTab';
import { ModeTab } from './parts/ModeTab';
import { BrainTab } from './parts/ModelTab';
import { AppsTab } from './parts/AppsTab';
import { ReaderTab } from './parts/ReaderTab';
import { PermissionsTab } from './parts/PermissionsTab';
import { SkillsTab } from './parts/SkillsTab';
import { UsageTab } from './parts/UsageTab';
import { VoiceTab } from './parts/VoiceTab';
import styles from './ClaudeSettingsPage.module.css';

const MAX_CHARS = 20000;
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

type Section = AgentSettingsTab;

const TITLES: Record<Section, string> = {
  geral: 'Contexto e detalhes',
  modelo: 'Cérebro',
  leitura: 'Leitura',
  voz: 'Voz',
  instr: 'Instruções',
  skills: 'Habilidades',
  mem: 'Memórias',
  apps: 'Apps',
  uso: 'Uso',
  perm: 'Permissões',
  modo: 'Modo de trabalho',
};

/** Memória do agente, relida quando ele guarda algo novo (cada memória guardada vira um cartão no chat). */
function useAgentMemory(id: string) {
  const saves = useAgentsStore(
    (s) => s.agents[id]?.items.reduce((n, it) => (it.kind === 'decision' && it.tone === 'memory' ? n + 1 : n), 0) ?? 0,
  );
  const [memory, setMemory] = useState<MemoryView | null>(null);
  const reload = useCallback(() => {
    void memoryList(id)
      .then(setMemory)
      .catch(() => setMemory({ enabled: true, items: [] }));
  }, [id]);
  useEffect(reload, [reload, saves]);
  return { memory, reload };
}

/** Habilidades que o agente desta pasta enxerga (pessoais, do projeto e da conta). */
function useSkills(projectPath: string) {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const reload = useCallback(() => {
    void skillsList(projectPath)
      .then(setSkills)
      .catch(() => setSkills([]));
  }, [projectPath]);
  useEffect(reload, [reload]);
  return { skills, reload };
}

/** Rascunho das seções que só valem ao clicar em Concluir (modelo, modo, voz e instruções). */
type Draft = { engine: Engine; model: ModelId; dsModel: DeepseekModelId; ocModel: string; codexModel: string; cursorModel: string; cursorMode: PermissionMode; mode: PermissionMode; effort: Effort; voice: string; instr: Instructions | null; readerOn: boolean; reader: ReaderConfig };

const draftOf = (agent: Agent): Draft => {
  const isDs = agent.config.engine === 'deepseek';
  const isOc = agent.config.engine === 'opencode';
  const m = agent.config.model;
  return {
    engine: agent.config.engine,
    model: !isDs && !isOc && (m === 'opus' || m === 'sonnet' || m === 'haiku') ? m : 'sonnet',
    dsModel: isDs && isDeepseekModel(m) ? m : 'deepseek-flash',
    ocModel: isOc ? m : '',
    codexModel: agent.config.engine === 'chatgpt' ? m : '',
    cursorModel: agent.config.engine === 'cursor' ? cursorModelId(m) : '',
    cursorMode: 'readOnly',
    mode: agent.config.permissionMode,
    effort: isDs ? deepseekEffort(agent.config.effort) : agent.config.effort,
    voice: voiceFor(agent.voice.voiceId),
    instr: agent.instructions ?? null,
    readerOn: !!agent.config.reader,
    reader: agent.config.reader ?? DEFAULT_READER,
  };
};

type Row = { id: Section; label: string; value: string; icon: IconName };

/** Configurações do agente numa gaveta à direita: o nome e as seções em grupos.
 *  Cada linha abre a seção numa janela. Habilidades, Permissões e Memórias valem na hora;
 *  modelo, modo, voz e instruções ao clicar em Concluir. */
export function ClaudeSettingsPage({ id, tab: initialSection }: { id: string; tab?: Section }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const setConfig = useAgentsStore((s) => s.setConfig);
  const closeModal = useUiStore((s) => s.closeModal);
  const fillComposer = useUiStore((s) => s.fillComposer);
  const { configure, switchEngine, changeMode, changeReader, applyInstructions } = useAgentActions();
  const { memory, reload: reloadMemory } = useAgentMemory(id);
  const { skills, reload: reloadSkills } = useSkills(agent?.config.projectPath ?? '');
  const tgLink = useTelegramStore((s) => s.links.find((l) => l.agentId === id));

  const [section, setSection] = useState<Section | null>(initialSection ?? null);
  const [draft, setDraft] = useState<Draft | null>(agent ? draftOf(agent) : null);
  const [name, setName] = useState(agent?.config.name ?? '');
  const [title, setTitle] = useState(agent?.config.title ?? '');
  const [description, setDescription] = useState(agent?.config.description ?? '');
  const [voiceError, setVoiceError] = useState('');
  const [instrError, setInstrError] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [engines, setEngines] = useState<EnginesStatus | null>(null);

  useEffect(() => () => stopPreview(), []);

  if (!agent || !draft) return null;
  const { config } = agent;
  const modelOf = (d: Draft) => (d.engine === 'cursor' ? d.cursorModel : d.engine === 'chatgpt' ? d.codexModel : d.engine === 'opencode' ? d.ocModel : d.engine === 'deepseek' ? d.dsModel : d.model);
  const nameOf = (d: Draft) =>
    d.engine === 'cursor' ? cursorModelName(d.cursorModel) : d.engine === 'chatgpt' ? (d.codexModel || 'Padrão do Codex') : d.engine === 'opencode' ? opencodeModelName(d.ocModel) : d.engine === 'deepseek' ? deepseekModelName(d.dsModel) : modelName(d.model);
  const effortOf = (d: Draft) => (d.engine === 'deepseek' ? deepseekEffort(d.effort) : d.effort);
  const needsMode = draft.engine === 'cursor' && config.engine !== 'cursor' && config.permissionMode === 'ask';
  const effortText = (d: Draft) => (d.engine === 'cursor' ? '' : ` · esforço ${effortName(d.effort)}`);
  const blocked = draft.engine !== config.engine ? engineBlocker(draft.engine, engines) : null;
  const patch = (p: Partial<Draft>) => setDraft({ ...draft, ...p });

  const open = (s: Section) => {
    setDraft(draftOf(agent)); // cada janela começa do que está valendo
    setVoiceError('');
    setInstrError('');
    setSection(s);
    if (s === 'modelo' || s === 'leitura') {
      void enginesStatus()
        .then(setEngines)
        .catch(() => setEngines({ claude: false, claudeLogin: false, deepseekKey: false, opencode: false, chatgpt: false, cursor: false }));
    }
  };
  const closeSection = () => {
    stopPreview();
    setSection(null);
  };

  /** Concluir: aplica o que a janela mudou. */
  const done = () => {
    if (section === 'modelo') {
      const m = modelOf(draft);
      const effort = effortOf(draft);
      if (draft.engine !== config.engine) {
        if (blocked) return; // o aviso já está na janela
        void switchEngine(id, { engine: draft.engine, model: m, effort, ...(needsMode ? { permissionMode: draft.cursorMode } : {}) });
      } else if (m !== config.model || effort !== config.effort) {
        void configure(id, { model: m, effort });
      }
    }
    if (section === 'leitura') {
      const next = draft.readerOn ? draft.reader : null;
      if (JSON.stringify(next) !== JSON.stringify(config.reader ?? null)) void changeReader(id, next);
    }
    if (section === 'modo' && draft.mode !== config.permissionMode) void changeMode(id, draft.mode);
    if (section === 'voz' && draft.voice !== agent.voice.voiceId) setVoice(id, { voiceId: draft.voice });
    if (section === 'instr' && (draft.instr?.text !== agent.instructions?.text || draft.instr?.name !== agent.instructions?.name)) {
      void applyInstructions(id, draft.instr);
    }
    closeSection();
  };

  const saveName = () => {
    const n = name.trim();
    if (!n) return setName(config.name);
    if (n !== config.name) setConfig(id, { name: n });
  };

  /** Título e descrição: só descrevem o agente (as regras dele ficam em Instruções). */
  const saveMeta = () => {
    const t = title.trim();
    const d = description.trim();
    if (t !== (config.title ?? '') || d !== (config.description ?? '')) setConfig(id, { title: t, description: d });
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!isMarkdown(f)) {
      setInstrError('Só arquivos .md são aceitos.');
      return;
    }
    setInstrError('');
    patch({ instr: { name: f.name, text: (await f.text()).slice(0, MAX_CHARS) } });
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

  // As linhas mostram o que está valendo (não o rascunho da janela aberta).
  const live = draftOf(agent);
  const curModel = `${engineShort(live.engine)} · ${nameOf(live)}`;
  const modelLabel = `${nameOf(draft)}${effortText(draft)}`;
  const ctxPct = agent.contextWindow ? Math.round((agent.contextUsed / agent.contextWindow) * 100) : 0;
  const reader = config.reader;
  const readerValue = !reader
    ? 'Desligada'
    : `${readerModelName(reader.model)} · ${reader.engine === 'claude' || reader.engine === 'deepseek' ? effortName(reader.effort) : engineShort(reader.engine)}`;
  // Mudar a Leitura reinicia o processo: só com o agente parado.
  const readerBusy = isBusy(agent.status);
  const readerStuck = draft.readerOn && (!draft.reader.model || !!engineBlocker(draft.reader.engine, engines));
  const skillsOn = skills ? skills.filter((s) => !(config.disabledSkills ?? []).includes(s.name)).length : 0;
  const memValue = !memory ? '' : !memory.enabled ? 'Desligada' : `${memory.items.length} ${memory.items.length === 1 ? 'salva' : 'salvas'}`;

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Modelos',
      rows: [
        { id: 'modelo', label: 'Cérebro', value: live.engine === 'cursor' ? curModel : `${curModel} · ${effortName(live.effort)}`, icon: 'chip' },
        ...(config.engine === 'claude' || config.engine === 'deepseek' ? [{ id: 'leitura', label: 'Leitura', value: readerValue, icon: 'eye' } satisfies Row] : []),
        { id: 'voz', label: 'Voz', value: voiceName(live.voice), icon: 'volume' },
      ],
    },
    {
      title: 'Sabe',
      rows: [
        { id: 'geral', label: 'Contexto', value: config.engine === 'cursor' ? '' : `${ctxPct}% usado`, icon: 'trend' },
        { id: 'instr', label: 'Instruções', value: agent.instructions ? 'Ativas' : '', icon: 'fileText' },
        { id: 'mem', label: 'Memórias', value: memValue, icon: 'bulb' },
        ...(config.engine === 'chatgpt' || config.engine === 'cursor' ? [] : [{ id: 'skills', label: 'Habilidades', value: skills ? `${skillsOn} ${skillsOn === 1 ? 'atribuída' : 'atribuídas'}` : '', icon: 'puzzle' } satisfies Row]),
      ],
    },
    {
      title: 'Faz',
      rows: [
        { id: 'apps', label: 'Apps', value: tgLink?.chats.length ? 'Telegram' : 'Nenhum conectado', icon: 'grid' },
        { id: 'uso', label: 'Uso', value: '', icon: 'gauge' },
      ],
    },
    { title: 'Regras', rows: [{ id: 'modo', label: 'Modo de trabalho', value: modeLabel(config.permissionMode), icon: 'bolt' }, { id: 'perm', label: 'Permissões', value: config.screenControl ? 'Máquina liberada' : 'Restrito', icon: 'shieldCheck' }] },
  ];

  return (
    <DrawerLayout titleId="cc-titulo" onClose={closeModal} escDisabled={section !== null}>
      {(closeDrawer) => (
        <div className={styles.drawer} data-hue={config.color}>
          <div className={styles.drTop}>
            <h2 id="cc-titulo" className={styles.drTitle}>Configurações</h2>
            <span className={styles.drSub}>{config.name}</span>
            <IconButton label="Fechar" tone="muted" size={40} onClick={closeDrawer} style={{ marginLeft: 'auto' }}>
              <Icon name="close" size={18} />
            </IconButton>
          </div>

          <div className={styles.drBody}>
            <div className={styles.drAvatar}>
              <Bot color={config.color} accessory={config.accessory} size={76} label={config.name} />
            </div>

            <div className={styles.drField}>
              <label htmlFor="ag-nome" className={styles.drLabel}>Nome</label>
              <input
                id="ag-nome"
                className={`${styles.drInput} selectable`}
                value={name}
                maxLength={40}
                placeholder="Nome do agente"
                onChange={(e) => setName(e.target.value)}
                onBlur={saveName}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </div>

            <div className={styles.drField}>
              <label htmlFor="ag-titulo" className={styles.drLabel}>Título</label>
              <input
                id="ag-titulo"
                className={`${styles.drInput} selectable`}
                value={title}
                maxLength={60}
                placeholder="Descreva o que seu agente faz"
                onChange={(e) => setTitle(e.target.value)}
                onBlur={saveMeta}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </div>

            <div className={styles.drField}>
              <label htmlFor="ag-desc" className={styles.drLabel}>Descrição</label>
              <textarea
                id="ag-desc"
                className={`${styles.drInput} ${styles.drArea} selectable`}
                rows={3}
                maxLength={400}
                value={description}
                placeholder="Descreva o agente"
                onChange={(e) => setDescription(e.target.value)}
                onBlur={saveMeta}
              />
            </div>

            {groups.map((g) => (
              <section key={g.title} className={styles.drGroup} aria-label={g.title}>
                <div className={styles.drGroupTitle}>{g.title}</div>
                <div className={styles.drList}>
                  {g.rows.map((r) => (
                    <button key={r.id} type="button" className={styles.drRow} onClick={() => open(r.id)}>
                      <Icon name={r.icon} size={17} />
                      <span className={styles.drRowLabel}>{r.label}</span>
                      <span className={styles.drRowValue}>{r.value}</span>
                      <Icon name="chevron" size={14} strokeWidth={2.2} />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {section &&
            createPortal(
            <ModalLayout titleId="cm-titulo" maxWidth={640} onClose={closeSection}>
              <div className={styles.sub}>
                <div className={styles.subTop}>
                  <h2 id="cm-titulo" className={styles.subTitle}>{TITLES[section]}</h2>
                  <IconButton label="Fechar" tone="muted" size={40} onClick={closeSection}>
                    <Icon name="close" size={18} />
                  </IconButton>
                </div>
                <div className={styles.subBody} key={section}>
                  {section === 'geral' && <GeneralTab agent={agent} modelLabel={modelLabel} />}
                  {section === 'modelo' && (
                    <BrainTab
                      engine={draft.engine}
                      engines={engines}
                      blocked={blocked}
                      onEngine={(e) => patch({ engine: e, effort: e === 'deepseek' ? deepseekEffort(draft.effort) : draft.effort })}
                      model={draft.model}
                      dsModel={draft.dsModel}
                      ocModel={draft.ocModel}
                      codexModel={draft.codexModel}
                      cursorModel={draft.cursorModel}
                      onCursorModel={(m) => patch({ cursorModel: m })}
                      cursorMode={needsMode ? draft.cursorMode : null}
                      onCursorMode={(m) => patch({ cursorMode: m })}
                      projectPath={config.projectPath}
                      effort={draft.effort}
                      onModel={(m) => patch({ model: m })}
                      onDsModel={(m) => patch({ dsModel: m })}
                      onOcModel={(m) => patch({ ocModel: m })}
                      onCodexModel={(m) => patch({ codexModel: m })}
                      keep={config.engine}
                      summary={`${engineName(draft.engine)} · ${modelLabel}.`}
                      onEffort={(e) => patch({ effort: e })}
                    />
                  )}
                  {section === 'leitura' && (
                    <ReaderTab
                      on={draft.readerOn}
                      onToggle={(readerOn) => patch({ readerOn })}
                      reader={draft.reader}
                      onChange={(r) => patch({ reader: r })}
                      engines={engines}
                      busy={readerBusy}
                    />
                  )}
                  {section === 'voz' && (
                    <VoiceTab voice={draft.voice} playing={playing} error={voiceError} onPick={(v) => patch({ voice: v })} onTest={(v) => void testVoice(v)} />
                  )}
                  {section === 'instr' && (
                    <InstructionsTab instructions={draft.instr} error={instrError} onFile={(e) => void onFile(e)} onRemove={() => patch({ instr: null })} />
                  )}
                  {section === 'skills' && (
                    <SkillsTab
                      agent={agent}
                      skills={skills}
                      reload={reloadSkills}
                      onUse={(n) => {
                        closeModal();
                        fillComposer(id, `/${n} `);
                      }}
                    />
                  )}
                  {section === 'mem' && <MemoryTab agentId={id} name={config.name} memory={memory} reload={reloadMemory} />}
                  {section === 'apps' && <AppsTab agent={agent} />}
                  {section === 'uso' && <UsageTab agent={agent} />}
                  {section === 'modo' && <ModeTab agent={agent} mode={draft.mode} onMode={(m) => patch({ mode: m })} />}
                  {section === 'perm' && <PermissionsTab agent={agent} />}
                </div>
                <div className={styles.footer}>
                  <Button variant="primary" size="lg" onClick={done} disabled={(section === 'modelo' && !!blocked) || (section === 'leitura' && (readerBusy || readerStuck))} style={{ padding: '0 22px' }}>
                    Concluir
                  </Button>
                </div>
              </div>
            </ModalLayout>,
            document.body,
          )}
        </div>
      )}
    </DrawerLayout>
  );
}
