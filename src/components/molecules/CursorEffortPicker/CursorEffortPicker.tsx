import { useEffect, useState } from 'react';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { cursorModels } from '@/services/cursor';
import type { Effort } from '@/types/agent';

type Props = {
  model: string;
  projectPath?: string;
  value: Effort;
  onChange: (e: Effort) => void;
};

export function CursorEffortPicker({ model, projectPath, value, onChange }: Props) {
  const [levels, setLevels] = useState<Effort[] | null>(null);

  useEffect(() => {
    let alive = true;
    setLevels(null);
    cursorModels(projectPath)
      .then((models) => alive && setLevels(models.find((m) => m.id === model)?.efforts ?? []))
      .catch(() => alive && setLevels([]));
    return () => {
      alive = false;
    };
  }, [model, projectPath]);

  useEffect(() => {
    if (levels?.length && !levels.includes(value)) onChange(levels.includes('high') ? 'high' : levels[0]);
  }, [levels, value, onChange]);

  if (!model) return <p>Escolha um modelo para ajustar o esforço.</p>;
  if (!levels) return <p>Procurando os níveis de esforço…</p>;
  if (!levels.length) return <p>Este modelo não tem esforço ajustável.</p>;
  return <EffortPicker value={value} onChange={onChange} levels={levels} />;
}
