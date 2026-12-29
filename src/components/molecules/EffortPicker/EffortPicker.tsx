import { SelectBox } from '@/components/molecules/SelectBox';
import type { Effort } from '@/types/agent';
import { EFFORTS } from '@/utils/labels';

type EffortPickerProps = {
  value: Effort;
  onChange: (e: Effort) => void;
  /** Níveis mostrados (padrão: todos). A DeepSeek só diferencia Baixo, Alto e Máximo. */
  levels?: Effort[];
  /** Dicas próprias (a Leitura descreve o esforço de outro jeito). */
  hints?: Record<Effort, string>;
};

/** Níveis de esforço numa lista suspensa, com o que cada um faz. */
export function EffortPicker({ value, onChange, levels, hints }: EffortPickerProps) {
  const options = EFFORTS.filter((e) => !levels || levels.includes(e.id)).map((e) => ({ id: e.id, name: e.name, desc: hints?.[e.id] ?? e.hint }));
  return <SelectBox label="Esforço" value={value} options={options} onChange={onChange} />;
}
