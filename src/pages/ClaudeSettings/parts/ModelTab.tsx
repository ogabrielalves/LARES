import { CursorEffortPicker } from '@/components/molecules/CursorEffortPicker';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { EnginePicker } from '@/components/molecules/EnginePicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { OpencodeModelPicker } from '@/components/molecules/OpencodeModelPicker';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS } from '@/services/deepseek';
import type { DeepseekModelId, Effort, Engine, EnginesStatus, ModelId, PermissionMode } from '@/types/agent';
import { modesFor } from '@/utils/labels';
import styles from '../ClaudeSettingsPage.module.css';

type ModelTabProps<T extends string> = {
  model: T;
  effort: Effort;
  onModel: (m: T) => void;
  onEffort: (e: Effort) => void;
  /** Modelos mostrados (padrão: os do Claude). */
  options?: { id: T; name: string; desc: string }[];
  /** Níveis de esforço mostrados (padrão: todos). */
  levels?: Effort[];
  /** Sem o painel em volta (dentro de outro painel). */
  bare?: boolean;
};

/** Aba Modelo: qual modelo e quanto esforço de raciocínio (Claude ou DeepSeek). */
export function ModelTab<T extends string>({ model, effort, onModel, onEffort, options, levels, bare }: ModelTabProps<T>) {
  return (
    <div className={bare ? styles.contents : `${styles.panel} ${styles.panelModel}`}>
      <ModelPicker value={model} onChange={onModel} options={options} />
      <EffortPicker value={effort} onChange={onEffort} levels={levels} />
    </div>
  );
}

/** Aba Modelo de um agente OpenCode: os modelos vêm do próprio OpenCode. */
export function OpencodeModelTab({ model, effort, onModel, onEffort, bare }: Omit<ModelTabProps<string>, 'options' | 'levels'>) {
  return (
    <div className={bare ? styles.contents : `${styles.panel} ${styles.panelModel}`}>
      <OpencodeModelPicker value={model} onChange={onModel} />
      <EffortPicker value={effort} onChange={onEffort} />
    </div>
  );
}

type BrainTabProps = {
  /** Programa escolhido na janela. */
  engine: Engine;
  engines: EnginesStatus | null;
  /** O que falta para usar o programa escolhido (`null`: nada). */
  blocked: string | null;
  onEngine: (e: Engine) => void;
  model: ModelId;
  dsModel: DeepseekModelId;
  ocModel: string;
  codexModel: string;
  cursorModel: string;
  onCursorModel: (m: string) => void;
  cursorMode: PermissionMode | null;
  onCursorMode: (m: PermissionMode) => void;
  projectPath: string;
  effort: Effort;
  onModel: (m: ModelId) => void;
  onDsModel: (m: DeepseekModelId) => void;
  onOcModel: (m: string) => void;
  onCodexModel: (m: string) => void;
  onEffort: (e: Effort) => void;
  /** Programa atual do agente: continua na lista mesmo se desconectar. */
  keep?: Engine;
  /** A escolha em uma linha, embaixo (ex.: "Claude Code · Sonnet · esforço médio."). */
  summary: string;
};

/** Cérebro: o programa (Claude, DeepSeek, OpenCode ou ChatGPT), o modelo dele e o esforço. */
export function BrainTab({ engine, engines, blocked, onEngine, model, dsModel, ocModel, codexModel, projectPath, effort, onModel, onDsModel, onOcModel, onCodexModel, onEffort, keep, cursorModel, onCursorModel, cursorMode, onCursorMode, summary }: BrainTabProps) {
  return (
    <div className={`${styles.panel} ${styles.panelModel}`}>
      <p className={styles.subtitle}>Qual programa e qual modelo vão pensar por este agente.</p>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Programa</legend>
        <EnginePicker value={engine} onChange={onEngine} engines={engines} keep={keep} compact />
        {blocked && <p className={styles.brainWarn} role="alert">{blocked}.</p>}
      </fieldset>
      {cursorMode && (
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Modo no Cursor</legend>
          <p className={styles.note}>O Cursor não tem o modo Perguntar. Escolha como este agente vai trabalhar.</p>
          {modesFor('cursor').map((m) => (
            <label key={m.id} style={{ display: 'block' }}>
              <input type="radio" name="cursor-mode" checked={cursorMode === m.id} onChange={() => onCursorMode(m.id)} /> {m.label}: {m.desc}
            </label>
          ))}
        </fieldset>
      )}
      {engine === 'cursor' ? (
        <>
          <OpencodeModelPicker key="cursor" catalog="cursor" projectPath={projectPath} value={cursorModel} onChange={onCursorModel} />
          <CursorEffortPicker model={cursorModel} projectPath={projectPath} value={effort} onChange={onEffort} />
        </>
      ) : engine === 'chatgpt' ? (
        <>
          <OpencodeModelPicker catalog="chatgpt" projectPath={projectPath} value={codexModel} onChange={onCodexModel} />
          <EffortPicker value={effort} onChange={onEffort} />
        </>
      ) : engine === 'opencode' ? (
        <OpencodeModelTab model={ocModel} effort={effort} onModel={onOcModel} onEffort={onEffort} bare />
      ) : engine === 'deepseek' ? (
        <ModelTab model={dsModel} effort={effort} onModel={onDsModel} onEffort={onEffort} options={DEEPSEEK_MODELS} levels={DEEPSEEK_EFFORTS} bare />
      ) : (
        <ModelTab model={model} effort={effort} onModel={onModel} onEffort={onEffort} bare />
      )}
      <p className={styles.summary}>{summary}</p>
    </div>
  );
}
