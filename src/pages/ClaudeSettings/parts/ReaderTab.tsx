import { engineName } from '@/components/atoms/EngineIcon';
import { Switch } from '@/components/atoms/Switch';
import { EffortPicker } from '@/components/molecules/EffortPicker';
import { EnginePicker, engineBlocker } from '@/components/molecules/EnginePicker';
import { ModelPicker } from '@/components/molecules/ModelPicker';
import { OpencodeModelPicker } from '@/components/molecules/OpencodeModelPicker';
import { DEEPSEEK_EFFORTS, DEEPSEEK_MODELS } from '@/services/deepseek';
import type { Effort, Engine, EnginesStatus, ReaderConfig } from '@/types/agent';
import { effortName } from '@/utils/labels';
import { readerModelName } from '@/utils/reader';
import styles from '../ClaudeSettingsPage.module.css';

const CLAUDE_READERS = [
  { id: 'haiku', name: 'Haiku', desc: 'Rápido e barato. Ótimo para ler muitos arquivos.' },
  { id: 'sonnet', name: 'Sonnet', desc: 'Lê com mais cuidado. Bom para código difícil.' },
  { id: 'opus', name: 'Opus', desc: 'O mais capaz. Costuma sair caro para só ler.' },
];

const HINTS: Record<Effort, string> = {
  low: 'Lê rápido e gasta pouco. Pode perder detalhes.',
  medium: 'Equilíbrio entre velocidade e atenção.',
  high: 'Lê com mais atenção. Mais lento e mais caro.',
  max: 'Leitura minuciosa de tudo. Use em código difícil.',
};

/** O Codex não serve de leitor. */
const READER_ENGINES: Engine[] = ['claude', 'deepseek', 'opencode', 'cursor'];

const FIRST_MODEL: Partial<Record<Engine, string>> = { claude: 'haiku', deepseek: 'deepseek-flash' };

type Props = {
  on: boolean;
  onToggle: (on: boolean) => void;
  reader: ReaderConfig;
  onChange: (r: ReaderConfig) => void;
  engines: EnginesStatus | null;
  busy: boolean;
};

/** Leitura: um modelo mais barato lê os arquivos grandes e passa só um resumo ao cérebro. */
export function ReaderTab({ on, onToggle, reader, onChange, engines, busy }: Props) {
  const { engine, model, effort } = reader;
  const blocked = on && engines ? engineBlocker(engine, engines) : null;
  const patch = (p: Partial<ReaderConfig>) => onChange({ ...reader, ...p });

  return (
    <div className={`${styles.panel} ${styles.panelModel}`}>
      <div className={styles.readerSwitch}>
        <p className={styles.subtitle}>Um modelo mais leve lê arquivos com mais de 2.000 linhas e passa um resumo ao cérebro. Economiza nesses arquivos, mas deixa o agente mais lento.</p>
        <Switch checked={on} onChange={onToggle} label="Ligar a Leitura" />
      </div>
      {busy && <p className={styles.brainWarn} role="alert">Espere a tarefa terminar para mudar a Leitura.</p>}
      {on && (
        <>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Programa</legend>
            <EnginePicker
              value={engine}
              onChange={(e) => patch({ engine: e, model: FIRST_MODEL[e] ?? '' })}
              engines={engines}
              keep={engine}
              only={READER_ENGINES}
              compact
            />
            {blocked && <p className={styles.brainWarn} role="alert">{blocked}.</p>}
            {engine !== 'claude' && (
              <p className={styles.readerWarn}>Os arquivos lidos vão para este provedor. Modelos grátis podem guardar o que recebem.</p>
            )}
          </fieldset>
          {engine === 'opencode' ? (
            <OpencodeModelPicker key="opencode" required value={model} onChange={(m) => patch({ model: m })} />
          ) : engine === 'cursor' ? (
            <OpencodeModelPicker key="cursor" catalog="cursorReader" value={model} onChange={(m) => patch({ model: m })} />
          ) : (
            <ModelPicker value={model} onChange={(m) => patch({ model: m })} options={engine === 'deepseek' ? DEEPSEEK_MODELS : CLAUDE_READERS} />
          )}
          {(engine === 'claude' || engine === 'deepseek') && (
            <EffortPicker value={effort} onChange={(e) => patch({ effort: e })} hints={HINTS} levels={engine === 'deepseek' ? DEEPSEEK_EFFORTS : undefined} />
          )}
          <p className={styles.summary}>
            {engineName(engine)} · {model ? readerModelName(model) : 'escolha um modelo'}
            {engine === 'claude' || engine === 'deepseek' ? ` · esforço ${effortName(effort)}` : ''}.
          </p>
        </>
      )}
    </div>
  );
}
