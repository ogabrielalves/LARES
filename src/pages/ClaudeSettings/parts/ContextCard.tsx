import { useEffect, useMemo } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { useAgentActions } from '@/hooks/useAgentActions';
import type { Agent } from '@/types/agent';
import { clock } from '@/utils/chat';
import { parseContextReport, type ContextCategory } from '@/utils/contextReport';
import { isBusy } from '@/utils/labels';
import { contextColor, toPct } from '@/utils/usage';
import styles from '../ClaudeSettingsPage.module.css';

/** Cor de cada parte do contexto (iguais nos dois temas). */
const COLORS: Record<string, string> = {
  'system prompt': '#8b7cf6',
  'system tools': '#4c8eea',
  'mcp tools': '#2bb3a2',
  'custom agents': '#e8669a',
  'memory files': '#e8a817',
  skills: '#f07a45',
  messages: '#4db65e',
};
const colorOf = (c: ContextCategory) => COLORS[c.key] ?? '#a3aab6';

/** 2600 -> "2,6 mil"; 11300 -> "11 mil"; 1000000 -> "1M"; 67 -> "67". */
function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)} mil`;
  if (n >= 1000) return `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return String(n);
}
const pctText = (p: number) => `${p.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/** Contexto detalhado, como no Cursor: o que ocupa espaço (prompt, ferramentas, skills, memória, mensagens). */
export function ContextCard({ agent }: { agent: Agent }) {
  const { id } = agent;
  const { refreshContext, compact } = useAgentActions();
  const busy = isBusy(agent.status);
  const report = useMemo(() => (agent.contextReport ? parseContextReport(agent.contextReport.text) : null), [agent.contextReport]);

  // Atualiza ao abrir e sempre que a conversa muda com o agente parado (o /context não entra na fila de uma tarefa).
  useEffect(() => {
    if (!busy && agent.alive && !agent.compacting) void refreshContext(id);
  }, [id, busy, agent.alive, agent.compacting, agent.items.length, agent.contextUsed, refreshContext]);

  const canCompact = agent.alive && !busy && !agent.compacting && agent.contextUsed > 0;
  const used = report?.categories.filter((c) => c.kind === 'used' && c.tokens > 0) ?? [];
  const reserve = report?.categories.find((c) => c.kind === 'reserve');
  const free = report?.categories.find((c) => c.kind === 'free');
  const deferred = report?.categories.filter((c) => c.kind === 'deferred' && c.tokens > 0) ?? [];
  const total = report?.total || agent.contextWindow;
  const pct = report ? report.pct : toPct(agent.contextUsed / agent.contextWindow);
  const usedTokens = report ? report.used : agent.contextUsed;

  let status = '';
  if (agent.contextLoading) status = 'Atualizando…';
  else if (busy) status = agent.contextReport ? `Atualiza quando ele terminar · leitura das ${clock(agent.contextReport.at)}` : 'Atualiza quando ele terminar';
  else if (agent.contextReport) status = `Atualizado às ${clock(agent.contextReport.at)}`;
  else if (!agent.alive) status = 'Agente encerrado';

  return (
    <section className={styles.ctxCard} aria-labelledby="ctx-title">
      <div className={styles.ctxHead}>
        <span id="ctx-title" className={styles.groupTitle}>Contexto</span>
        <span className={styles.ctxTotal}>
          {fmt(usedTokens)} de {fmt(total)} · <strong>{pctText(pct)}</strong>
        </span>
      </div>

      <div
        role="img"
        aria-label={report ? `Contexto: ${used.map((c) => `${c.label} ${fmt(c.tokens)}`).join(', ')}` : `Contexto usado: ${pct}%`}
        className={styles.ctxBar}
      >
        {report ? (
          <>
            {used.map((c) => (
              <span key={c.key} className={styles.seg} style={{ flexBasis: `${(c.tokens / total) * 100}%`, background: colorOf(c) }} title={`${c.label}: ${fmt(c.tokens)}`} />
            ))}
            <span className={styles.segGap} />
            {reserve && reserve.tokens > 0 && (
              <span className={`${styles.seg} ${styles.segReserve}`} style={{ flexBasis: `${(reserve.tokens / total) * 100}%` }} title={`${reserve.label}: ${fmt(reserve.tokens)}`} />
            )}
          </>
        ) : (
          <span className={styles.seg} style={{ flexBasis: `${pct}%`, background: contextColor(pct) }} />
        )}
      </div>

      {report ? (
        <ul className={styles.legend}>
          {used.map((c) => (
            <li key={c.key}>
              <span className={styles.swatch} style={{ background: colorOf(c) }} aria-hidden="true" />
              <span className={styles.legName}>{c.label}</span>
              <span className={styles.legNum}>{fmt(c.tokens)}</span>
            </li>
          ))}
          {reserve && reserve.tokens > 0 && (
            <li title="Espaço guardado para o Claude Code compactar a conversa sozinho quando ela encher.">
              <span className={`${styles.swatch} ${styles.segReserve}`} aria-hidden="true" />
              <span className={styles.legName}>{reserve.label}</span>
              <span className={styles.legNum}>{fmt(reserve.tokens)}</span>
            </li>
          )}
          {free && (
            <li>
              <span className={`${styles.swatch} ${styles.swatchFree}`} aria-hidden="true" />
              <span className={styles.legName}>{free.label}</span>
              <span className={styles.legNum}>{fmt(free.tokens)}</span>
            </li>
          )}
        </ul>
      ) : (
        <p className={styles.ctxEmpty}>{agent.alive ? 'Carregando o detalhamento…' : 'O detalhamento aparece com o agente rodando.'}</p>
      )}

      {deferred.length > 0 && (
        <p className={styles.ctxNote}>
          <Icon name="info" size={14} />
          {deferred.map((c) => `${c.label} (${fmt(c.tokens)})`).join(' e ')}: ficam de fora até o agente precisar delas.
        </p>
      )}

      {report && report.sections.length > 0 && (
        <div className={styles.ctxSections}>
          {report.sections.map((s) => {
            const max = Math.max(1, ...s.items.map((i) => i.tokens));
            return (
              <details key={s.key} className={styles.ctxSection}>
                <summary>
                  <Icon name="chevron" size={13} />
                  <span className={styles.secTitle}>{s.title}</span>
                  <span className={styles.secCount}>{s.items.length}</span>
                  <span className={styles.secTok}>{fmt(s.tokens)}</span>
                </summary>
                <ul className={styles.secList}>
                  {s.items.map((it, i) => (
                    <li key={`${it.name}-${i}`} title={it.title ?? it.name}>
                      <span className={styles.itName}>{it.name}</span>
                      {it.detail && <span className={styles.itDetail}>{it.detail}</span>}
                      <span className={styles.itBar} aria-hidden="true">
                        <span style={{ width: `${(it.tokens / max) * 100}%` }} />
                      </span>
                      <span className={styles.itTok}>{fmt(it.tokens)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}

      <div className={styles.ctxFoot}>
        <span className={styles.ctxStatus} role="status">
          {status}
        </span>
        <button
          type="button"
          className={styles.ctxIconBtn}
          aria-label="Atualizar detalhamento"
          title="Atualizar"
          disabled={busy || !agent.alive || agent.contextLoading || agent.compacting}
          onClick={() => void refreshContext(id)}
        >
          <Icon name="replay" size={15} />
        </button>
        <button type="button" className={styles.ctxBtn} disabled={!canCompact} onClick={() => void compact(id)}>
          {agent.compacting ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="compress" size={15} />}
          {agent.compacting ? 'Compactando…' : 'Compactar contexto'}
        </button>
      </div>
    </section>
  );
}
