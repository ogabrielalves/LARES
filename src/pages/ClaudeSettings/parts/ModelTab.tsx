import { EffortPicker } from '@/components/molecules/EffortPicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { OpencodeModelPicker } from '@/components/molecules/OpencodeModelPicker';
import type { Effort } from '@/types/agent';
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
};

/** Aba Modelo: qual modelo e quanto esforço de raciocínio (Claude ou DeepSeek). */
export function ModelTab<T extends string>({ model, effort, onModel, onEffort, options, levels }: ModelTabProps<T>) {
  return (
    <div className={`${styles.panel} ${styles.panelModel}`}>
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
export function OpencodeModelTab({ model, effort, onModel, onEffort }: Omit<ModelTabProps<string>, 'options' | 'levels'>) {
  return (
    <div className={`${styles.panel} ${styles.panelModel}`}>
      <OpencodeModelPicker value={model} onChange={onModel} />
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Esforço</legend>
        <EffortPicker value={effort} onChange={onEffort} />
      </fieldset>
    </div>
  );
}
