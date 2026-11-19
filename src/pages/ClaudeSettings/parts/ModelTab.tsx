import { EffortPicker } from '@/components/molecules/EffortPicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import type { Effort, ModelId } from '@/types/agent';
import styles from '../ClaudeSettingsPage.module.css';

type ModelTabProps = {
  model: ModelId;
  effort: Effort;
  onModel: (m: ModelId) => void;
  onEffort: (e: Effort) => void;
};

/** Aba Modelo: qual modelo e quanto esforço de raciocínio. */
export function ModelTab({ model, effort, onModel, onEffort }: ModelTabProps) {
  return (
    <div className={`${styles.panel} ${styles.panelModel}`}>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Modelo</legend>
        <ModelPicker value={model} onChange={onModel} />
      </fieldset>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Esforço</legend>
        <EffortPicker value={effort} onChange={onEffort} />
      </fieldset>
    </div>
  );
}
