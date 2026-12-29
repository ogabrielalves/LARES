import { useEffect, useState } from 'react';
import { SelectBox } from '@/components/molecules/SelectBox';
import { errorMessage } from '@/services/agents';
import { OPENCODE_DEFAULT, opencodeModels } from '@/services/opencode';
import { codexModels } from '@/services/codex';
import { cursorModels, cursorReaderModels } from '@/services/cursor';
import type { OpencodeModel } from '@/types/agent';

type Option = { id: string; name: string; desc: string };

const toOptions = (models: OpencodeModel[]): Option[] => [
  { id: OPENCODE_DEFAULT, name: 'Padrão do OpenCode', desc: 'O modelo configurado lá' },
  ...models.map((m) => ({ id: m.id, name: m.name, desc: m.free ? `${m.provider} · grátis` : m.provider })),
];

type Props = {
  value: string;
  onChange: (id: string) => void;
  /** Rótulo do campo (fica na mesma linha do contador). */
  label?: string;
  catalog?: 'opencode' | 'chatgpt' | 'cursor' | 'cursorReader';
  /** Esconde a opção "Padrão do programa" (a Leitura pede um modelo certo). */
  required?: boolean;
  projectPath?: string;
};

/** Busca e escolha de modelos oferecidos pelo OpenCode ou pelo Codex. */
export function OpencodeModelPicker({ value, onChange, label = 'Modelo', catalog = 'opencode', projectPath, required = false }: Props) {
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState('');
  const program = catalog === 'chatgpt' ? 'Codex' : catalog === 'cursor' || catalog === 'cursorReader' ? 'Cursor' : 'OpenCode';

  useEffect(() => {
    let alive = true;
    setOptions(null);
    setError('');
    const request = catalog === 'cursorReader'
      ? cursorReaderModels()
      : catalog === 'cursor'
      ? cursorModels(projectPath).then((models) => [{ id: '', name: 'Padrão do Cursor', desc: 'O modelo configurado no Cursor' }, ...models])
      : catalog === 'chatgpt'
      ? codexModels(projectPath).then((models) => [
          { id: '', name: 'Padrão do Codex', desc: 'O modelo configurado no Codex' },
          ...models,
        ])
      : opencodeModels().then((models) => toOptions(models).slice(required ? 1 : 0));
    request
      .then((models) => alive && setOptions(models))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [catalog, projectPath, required]);

  return (
    <SelectBox
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      search={`Buscar modelo do ${program}…`}
      count={options ? `${options.length} modelos` : undefined}
      loadingText={`Buscando modelos do ${program}…`}
      error={error ? `Não deu para listar os modelos do ${program}: ${error}` : undefined}
    />
  );
}
