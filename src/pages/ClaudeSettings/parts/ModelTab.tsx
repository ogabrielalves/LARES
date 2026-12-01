import { EffortPicker } from '@/components/molecules/EffortPicker';
import { EnginePicker } from '@/components/molecules/EnginePicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { OpencodeModelPicker } from '@/components/molecules/OpencodeModelPicker';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS } from '@/services/deepseek';
import type { DeepseekModelId, Effort, Engine, EnginesStatus, ModelId } from '@/types/agent';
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
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Modelo</legend>
        <ModelPicker value={model} onChange={onModel} options={options} />
      </fieldset>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Esforço</legend>
        <EffortPicker value={effort} onChange={onEffort} levels={levels} />
      </fieldset>
    </div>
  );
}

/** Aba Modelo de um agente OpenCode: os modelos vêm do próprio OpenCode. */
export function OpencodeModelTab({ model, effort, onModel, onEffort, bare }: Omit<ModelTabProps<string>, 'options' | 'levels'>) {
  return (
    <div className={bare ? styles.contents : `${styles.panel} ${styles.panelModel}`}>
      <OpencodeModelPicker value={model} onChange={onModel} />
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Esforço</legend>
        <EffortPicker value={effort} onChange={onEffort} />
      </fieldset>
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
  projectPath: string;
  effort: Effort;
  onModel: (m: ModelId) => void;
  onDsModel: (m: DeepseekModelId) => void;
  onOcModel: (m: string) => void;
  onCodexModel: (m: string) => void;
  onEffort: (e: Effort) => void;
  /** Programa atual do agente: continua na lista mesmo se desconectar. */
  keep?: Engine;
};

/** Cérebro: o programa (Claude, DeepSeek, OpenCode ou ChatGPT), o modelo dele e o esforço. */
export function BrainTab({ engine, engines, blocked, onEngine, model, dsModel, ocModel, codexModel, projectPath, effort, onModel, onDsModel, onOcModel, onCodexModel, onEffort, keep }: BrainTabProps) {
  return (
    <div className={`${styles.panel} ${styles.panelModel}`}>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Programa</legend>
        <EnginePicker value={engine} onChange={onEngine} engines={engines} keep={keep} compact />
        {blocked && <p className={styles.brainWarn} role="alert">{blocked}.</p>}
      </fieldset>
      {engine === 'chatgpt' ? (
        <>
          <OpencodeModelPicker catalog="chatgpt" projectPath={projectPath} value={codexModel} onChange={onCodexModel} />
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Esforço</legend>
            <EffortPicker value={effort} onChange={onEffort} />
          </fieldset>
        </>
      ) : engine === 'opencode' ? (
        <OpencodeModelTab model={ocModel} effort={effort} onModel={onOcModel} onEffort={onEffort} bare />
      ) : engine === 'deepseek' ? (
        <ModelTab model={dsModel} effort={effort} onModel={onDsModel} onEffort={onEffort} options={DEEPSEEK_MODELS} levels={DEEPSEEK_EFFORTS} bare />
      ) : (
        <ModelTab model={model} effort={effort} onModel={onModel} onEffort={onEffort} bare />
      )}
    </div>
  );
}
