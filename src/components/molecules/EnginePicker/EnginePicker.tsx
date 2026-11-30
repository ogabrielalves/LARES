import { EngineIcon, engineName } from '@/components/atoms/EngineIcon';
import type { Engine, EnginesStatus } from '@/types/agent';
import styles from './EnginePicker.module.css';

export const ENGINES: Engine[] = ['claude', 'deepseek', 'opencode'];

/** O que falta para usar este programa (`null`: nada). */
export function engineBlocker(e: Engine, engines: EnginesStatus | null): string | null {
  if (!engines) return 'Procurando…';
  if (e === 'opencode') return engines.opencode ? null : 'O OpenCode não está instalado';
  if (!engines.claude) return 'O Claude Code não está instalado';
  if (e === 'deepseek' && !engines.deepseekKey) return 'Falta a chave da DeepSeek';
  return null;
}

function engineDesc(e: Engine, engines: EnginesStatus | null): string {
  const block = engineBlocker(e, engines);
  if (e === 'claude') return block ?? 'Cota da assinatura (ou API).';
  if (e === 'deepseek') return block === 'Falta a chave da DeepSeek' ? 'Falta a chave: cole em Configurações › Integrações.' : (block ?? 'Saldo pré-pago da sua chave.');
  return block ? 'Não instalado: veja opencode.ai.' : 'Vários modelos, de vários provedores.';
}

type Props = {
  value: Engine | null;
  onChange: (e: Engine) => void;
  engines: EnginesStatus | null;
  /** Cartões menores (dentro de uma janela). */
  compact?: boolean;
};

/** Os programas que podem pensar por um agente, em cartões, com o que falta para cada um. */
export function EnginePicker({ value, onChange, engines, compact = false }: Props) {
  return (
    <div role="radiogroup" aria-label="Programa" className={styles.grid}>
      {ENGINES.map((e) => (
        <button
          key={e}
          type="button"
          role="radio"
          aria-checked={value === e}
          className={`${styles.card} ${compact ? styles.compact : ''} ${value === e ? styles.on : ''}`}
          onClick={() => onChange(e)}
        >
          <span className={styles.logo}><EngineIcon engine={e} size={e === 'opencode' ? (compact ? 20 : 24) : compact ? 22 : 26} /></span>
          <span className={styles.text}>
            <span className={styles.name}>{engineName(e)}</span>
            <span className={styles.desc}>{engineDesc(e, engines)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
