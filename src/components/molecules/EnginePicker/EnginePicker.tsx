import { EngineIcon, engineName } from '@/components/atoms/EngineIcon';
import type { Engine, EnginesStatus } from '@/types/agent';
import styles from './EnginePicker.module.css';

export const ENGINES: Engine[] = ['claude', 'deepseek', 'opencode', 'chatgpt', 'cursor'];

/** O que falta para usar este programa (`null`: nada). */
export function engineBlocker(e: Engine, engines: EnginesStatus | null): string | null {
  if (!engines) return 'Procurando…';
  if (e === 'chatgpt') return engines.chatgpt ? null : 'O Codex não está instalado ou conectado. Veja Configurações › Integrações';
  if (e === 'cursor') return engines.cursor ? null : 'O Cursor CLI não está instalado ou conectado. Veja Configurações › Integrações';
  if (e === 'opencode') return engines.opencode ? null : 'O OpenCode não está instalado';
  if (!engines.claude) return 'O Claude Code não está instalado';
  if (e === 'claude' && !engines.claudeLogin) return 'O Claude Code está sem login. Rode claude login no terminal';
  if (e === 'deepseek' && !engines.deepseekKey) return 'Falta a chave da DeepSeek';
  return null;
}

/** Programas prontos para usar (instalados e conectados); `keep` fica mesmo sem estar pronto. */
export function availableEngines(engines: EnginesStatus | null, keep?: Engine): Engine[] {
  return ENGINES.filter((e) => e === keep || engineBlocker(e, engines) === null);
}

function engineDesc(e: Engine, engines: EnginesStatus | null): string {
  const block = engineBlocker(e, engines);
  if (block) return `${block}.`;
  if (e === 'claude') return 'Cota da assinatura (ou API).';
  if (e === 'deepseek') return 'Saldo pré-pago da sua chave.';
  if (e === 'chatgpt') return 'Cota da sua conta do ChatGPT.';
  if (e === 'cursor') return 'Cota da sua conta do Cursor.';
  return 'Vários modelos, de vários provedores.';
}

type Props = {
  value: Engine | null;
  onChange: (e: Engine) => void;
  engines: EnginesStatus | null;
  /** Cartões menores (dentro de uma janela). */
  compact?: boolean;
  /** Programa atual do agente: aparece mesmo se deixou de estar conectado. */
  keep?: Engine;
  /** Limita os programas oferecidos. */
  only?: Engine[];
};

/** Os programas conectados que podem pensar por um agente, em cartões. */
export function EnginePicker({ value, onChange, engines, compact = false, keep, only }: Props) {
  return (
    <div role="radiogroup" aria-label="Programa" className={styles.grid}>
      {availableEngines(engines, keep).filter((e) => !only || only.includes(e)).map((e) => (
        <button
          key={e}
          type="button"
          role="radio"
          aria-checked={value === e}
          className={`${styles.card} ${compact ? styles.compact : ''} ${value === e ? styles.on : ''}`}
          onClick={() => onChange(e)}
        >
          <span className={styles.logo}><EngineIcon engine={e} size={e === 'opencode' ? 24 : 26} /></span>
          <span className={styles.text}>
            <span className={styles.name}>{engineName(e)}</span>
            <span className={styles.desc}>{engineDesc(e, engines)}</span>
          </span>
          <span className={styles.radio} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
