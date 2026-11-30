import { useEffect, useState } from 'react';
import { engineName } from '@/components/atoms/EngineIcon';
import { deepseekBalance, formatBalance } from '@/services/deepseek';
import type { Agent } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { folderName } from '@/utils/labels';
import { ContextCard } from './ContextCard';
import styles from '../ClaudeSettingsPage.module.css';

const EDIT_TOOLS = new Set(['Write', 'Edit', 'NotebookEdit']);

/** Arquivos que o agente criou ou editou nesta conversa (do mais novo para o mais antigo). */
function touchedFiles(agent: Agent): string[] {
  const out: string[] = [];
  for (let i = agent.items.length - 1; i >= 0; i--) {
    const it = agent.items[i];
    if (it.kind !== 'tool' || !EDIT_TOOLS.has(it.name)) continue;
    const p = it.input.file_path ?? it.input.notebook_path;
    if (typeof p !== 'string' || !p) continue;
    const name = fileBaseName(p);
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

function useDeepseekBalance(enabled: boolean, model: string, refreshKey: number) {
  const [text, setText] = useState<string | null>(null);
  const [low, setLow] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void deepseekBalance(model)
      .then((b) => {
        if (!alive) return;
        setText(formatBalance(b));
        setLow(!b.available);
      })
      .catch(() => alive && setText('indisponível'));
    return () => {
      alive = false;
    };
  }, [enabled, model, refreshKey]);
  return { text, low };
}

type GeneralTabProps = {
  agent: Agent;
  /** "Modelo · esforço" escolhidos agora na aba Modelo (ainda sem salvar). */
  modelLabel: string;
};

/** Aba Geral: detalhes do agente e o contexto detalhado. */
export function GeneralTab({ agent, modelLabel }: GeneralTabProps) {
  const { config } = agent;
  const isDs = config.engine === 'deepseek';
  const balance = useDeepseekBalance(isDs, config.model, agent.totalTokens);

  const files = touchedFiles(agent);

  const rows: { k: string; v: string; mono?: boolean; danger?: boolean }[] = [
    { k: 'Programa', v: engineName(config.engine ?? 'claude') },
    { k: 'Projeto', v: folderName(config.projectPath), mono: true },
    { k: 'Modelo', v: modelLabel },
    { k: 'Tokens', v: agent.totalTokens.toLocaleString('pt-BR') },
  ];
  if (isDs) rows.push({ k: 'Saldo', v: `${balance.text ?? '…'}${balance.low ? ' · sem saldo' : ''}`, danger: balance.low });
  rows.push({ k: 'Arquivos', v: files.length ? files.join(', ') : 'Nenhum ainda', mono: files.length > 0 });

  return (
    <div className={`${styles.panel} ${styles.panelGeneral}`}>
      <ContextCard agent={agent} />

      <section className={styles.group}>
        <h3 className={styles.groupTitle}>Detalhes</h3>
        <dl className={styles.info}>
          {rows.map((r) => (
            <div key={r.k} className={styles.infoRow}>
              <dt>{r.k}</dt>
              <dd className={`${r.mono ? styles.mono : ''} selectable`} style={r.danger ? { color: 'var(--danger)', fontWeight: 600 } : undefined} title={r.k === 'Projeto' ? config.projectPath : r.v}>
                {r.v}
              </dd>
            </div>
          ))}
        </dl>
      </section>


    </div>
  );
}
