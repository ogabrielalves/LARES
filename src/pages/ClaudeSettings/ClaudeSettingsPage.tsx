import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { memoryList, type MemoryView } from '@/services/memory';
import { skillsList, type Skill } from '@/services/skills';
import { playPreview, stopPreview } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { voiceFor } from '@/stores/settingsStore';
import { useUiStore, type AgentSettingsTab } from '@/stores/uiStore';
import type { DeepseekModelId, Effort, ModelId, Instructions } from '@/types/agent';
import { effortName, modelName } from '@/utils/labels';
import { voiceName, type Voice } from '@/utils/voices';
import { ModelTab } from './parts/ModelTab';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS, deepseekEffort, deepseekModelName, isDeepseekModel } from '@/services/deepseek';
import { GeneralTab } from './parts/GeneralTab';
import { MemoryTab } from './parts/MemoryTab';
import { PermissionsTab } from './parts/PermissionsTab';
import { InstructionsTab } from './parts/InstructionsTab';
import { SkillsTab } from './parts/SkillsTab';
import { VoiceTab } from './parts/VoiceTab';
import styles from './ClaudeSettingsPage.module.css';

const MAX_CHARS = 20000;
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

type Tab = AgentSettingsTab;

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

/** Configurações do agente (Claude ou DeepSeek), com um menu lateral de seções.
 *  Habilidades, Permissões e Memória valem na hora; modelo, voz e instruções só ao clicar em Salvar. */
export function ClaudeSettingsPage({ id, tab: initialTab }: { id: string; tab?: Tab }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const closeModal = useUiStore((s) => s.closeModal);
  const { configure, applyInstructions } = useAgentActions();
  const fillComposer = useUiStore((s) => s.fillComposer);
  const { memory, reload: reloadMemory } = useAgentMemory(id);
  const { skills, reload: reloadSkills } = useSkills(agent?.config.projectPath ?? '');

  const [tab, setTab] = useState<Tab>(initialTab ?? 'geral');
  const isDs = agent?.config.engine === 'deepseek';
  const [model, setModel] = useState<ModelId>(!isDs && agent && !isDeepseekModel(agent.config.model) ? agent.config.model : 'sonnet');
  const [dsModel, setDsModel] = useState<DeepseekModelId>(isDs && agent && isDeepseekModel(agent.config.model) ? agent.config.model : 'deepseek-flash');
  const [effort, setEffort] = useState<Effort>(isDs ? deepseekEffort(agent?.config.effort ?? 'high') : (agent?.config.effort ?? 'high'));
  const [voice, setVoiceId] = useState<string>(voiceFor(agent?.voice.voiceId));
  const [instr, setInstr] = useState<Instructions | null>(agent?.instructions ?? null);
  const [voiceError, setVoiceError] = useState('');
  const [instrError, setInstrError] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => () => stopPreview(), []);

  if (!agent) return null;
  const { config } = agent;

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!isMarkdown(f)) {
      setInstrError('Só arquivos .md são aceitos.');
      return;
    }
    setInstrError('');
    setInstr({ name: f.name, text: (await f.text()).slice(0, MAX_CHARS) });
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
    if (instr?.text !== agent.instructions?.text || instr?.name !== agent.instructions?.name) void applyInstructions(id, instr);
    closeModal();
  };

  const modelLabel = `${isDs ? deepseekModelName(dsModel) : modelName(model)} · esforço ${effortName(effort)}`;
  const skillsOn = skills ? skills.filter((s) => !(config.disabledSkills ?? []).includes(s.name)).length : 0;
  const skillsNote = !skills ? '' : skills.length === 0 ? 'Nenhuma' : `${skillsOn} ${skillsOn === 1 ? 'ativa' : 'ativas'}`;
  const memNote = !memory ? '' : !memory.enabled ? 'Desligada' : `${memory.items.length} ${memory.items.length === 1 ? 'memória' : 'memórias'}`;
  const tabs: { id: Tab; label: string; note: string; icon: IconName }[] = [
    { id: 'geral', label: 'Geral', note: '', icon: 'info' },
    { id: 'modelo', label: 'Modelo', note: isDs ? deepseekModelName(dsModel) : modelName(model), icon: 'chip' },
    { id: 'voz', label: 'Voz', note: voiceName(voice), icon: 'volume' },
    { id: 'instr', label: 'Instruções', note: instr ? 'Ativas' : 'Nenhuma', icon: 'user' },
    { id: 'skills', label: 'Habilidades', note: skillsNote, icon: 'puzzle' },
    { id: 'perm', label: 'Permissões', note: config.screenControl ? 'Máquina liberada' : 'Restrito', icon: 'shieldCheck' },
    { id: 'mem', label: 'Memória', note: memNote, icon: 'bulb' },
  ];

  return (
    <ModalLayout titleId="cc-titulo" maxWidth={880} onClose={closeModal}>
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

        <div className={styles.split}>
          <nav className={styles.menu} role="tablist" aria-orientation="vertical" aria-label="Seções">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`cc-tab-${t.id}`}
                aria-selected={t.id === tab}
                aria-controls="cc-panel"
                title={t.label}
                className={`${styles.menuItem} ${t.id === tab ? styles.menuOn : ''}`}
                onClick={() => setTab(t.id)}
              >
                <span className={styles.menuIcon} aria-hidden="true">
                  <Icon name={t.icon} size={17} />
                </span>
                <span className={styles.menuText}>
                  <span className={styles.menuLabel}>{t.label}</span>
                  {t.note && <span className={styles.menuNote}>{t.note}</span>}
                </span>
              </button>
            ))}
          </nav>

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
            {tab === 'instr' && <InstructionsTab instructions={instr} error={instrError} onFile={(e) => void onFile(e)} onRemove={() => setInstr(null)} />}
            {tab === 'skills' && (
              <SkillsTab
                agent={agent}
                skills={skills}
                reload={reloadSkills}
                onUse={(name) => {
                  closeModal();
                  fillComposer(id, `/${name} `);
                }}
              />
            )}
            {tab === 'mem' && <MemoryTab agentId={id} name={config.name} memory={memory} reload={reloadMemory} />}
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
