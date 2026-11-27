import { useEffect, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { useAgentActions } from '@/hooks/useAgentActions';
import { deepseekBalance, formatBalance } from '@/services/deepseek';
import type { Agent } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { folderName, isBusy } from '@/utils/labels';
import { contextColor, formatTokens, toPct } from '@/utils/usage';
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

/** Aba Geral: detalhes e contexto do agente. */
export function GeneralTab({ agent, modelLabel }: GeneralTabProps) {
  const { id, config } = agent;
  const { compact } = useAgentActions();
  const isDs = config.engine === 'deepseek';
  const balance = useDeepseekBalance(isDs, config.model, agent.totalTokens);

  const files = touchedFiles(agent);
  const pct = toPct(agent.contextUsed / agent.contextWindow);
  const canCompact = agent.alive && !isBusy(agent.status) && !agent.compacting && agent.contextUsed > 0;

  const rows: { k: string; v: string; mono?: boolean; danger?: boolean }[] = [
    { k: 'Programa', v: isDs ? 'DeepSeek' : 'Claude Code' },
    { k: 'Projeto', v: folderName(config.projectPath), mono: true },
    { k: 'Modelo', v: modelLabel },
    { k: 'Tokens', v: agent.totalTokens.toLocaleString('pt-BR') },
  ];
  if (isDs) rows.push({ k: 'Saldo', v: `${balance.text ?? '…'}${balance.low ? ' · sem saldo' : ''}`, danger: balance.low });
  rows.push({ k: 'Arquivos', v: files.length ? files.join(', ') : 'Nenhum ainda', mono: files.length > 0 });

  return (
    <div className={`${styles.panel} ${styles.panelGeneral}`}>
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

      <section className={styles.ctxCard} aria-label="Contexto">
        <div className={styles.ctxHead}>
          <span className={styles.groupTitle}>Contexto</span>
          <span className={styles.ctxPct}>{pct}%</span>
        </div>
        <div role="progressbar" aria-label="Contexto usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={styles.ctxBar}>
          <div style={{ width: `${pct}%`, background: contextColor(pct) }} />
        </div>
        <div className={styles.ctxFoot}>
          <span>
            {formatTokens(agent.contextUsed)} de {formatTokens(agent.contextWindow)} tokens · {formatTokens(Math.max(0, agent.contextWindow - agent.contextUsed))} livres
          </span>
          <button type="button" className={styles.ctxBtn} disabled={!canCompact} onClick={() => void compact(id)}>
            {agent.compacting ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="compress" size={15} />}
            {agent.compacting ? 'Compactando…' : 'Compactar contexto'}
          </button>
        </div>
      </section>

    </div>
  );
}
