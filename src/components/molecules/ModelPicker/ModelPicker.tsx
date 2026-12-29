import { SelectBox, type SelectOption } from '@/components/molecules/SelectBox';
import { MODELS } from '@/utils/labels';

type ModelPickerProps<T extends string> = {
  value: T;
  onChange: (m: T) => void;
  /** Modelos mostrados (padrão: Opus, Sonnet e Haiku do Claude). */
  options?: SelectOption<T>[];
};

/** Modelos do Claude ou da DeepSeek numa lista suspensa. */
export function ModelPicker<T extends string>({ value, onChange, options }: ModelPickerProps<T>) {
  const list = options ?? (MODELS as unknown as SelectOption<T>[]);
  return <SelectBox label="Modelo" value={value} options={list} onChange={onChange} count={`${list.length} modelos`} />;
}
