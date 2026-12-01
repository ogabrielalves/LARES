import { useEffect, useMemo, useState } from 'react';
import { shellSavings, type ShellSavings } from '@/services/agents';
import { useToolUsageStore } from '@/stores/toolUsageStore';
import styles from '../UsagePage.module.css';

const tok = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi` : n >= 1000 ? `${Math.round(n / 1000)} mil` : String(Math.round(n));
const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/** Quantas linhas o ranking mostra (o resto vira "outras"). */
const TOP = 8;

/**
 * O que mais ocupou o contexto dos agentes no período: o resultado de cada ferramenta (estimado pelo
 * tamanho), as leituras repetidas de arquivo que não mudou e o que o filtro do terminal economizou.
 */
export function ContextUse({ days, since }: { days: string[]; since: number }) {
  const ledger = useToolUsageStore((s) => s.days);
  const [shell, setShell] = useState<ShellSavings | null>(null);

  useEffect(() => {
    void shellSavings(since).then(setShell).catch(() => setShell(null));
  }, [since]);

  const { rows, total, repeatReads, repeatTokens } = useMemo(() => {
    const sum = new Map<string, { calls: number; tokens: number }>();
    let repeatReads = 0;
    let repeatTokens = 0;
    for (const day of days) {
      const d = ledger[day];
      if (!d) continue;
      repeatReads += d.repeatReads;
      repeatTokens += d.repeatTokens;
      for (const [k, t] of Object.entries(d.tools)) {
        const cur = sum.get(k) ?? { calls: 0, tokens: 0 };
        sum.set(k, { calls: cur.calls + t.calls, tokens: cur.tokens + t.tokens });
      }
    }
    const all = [...sum.entries()].sort((a, b) => b[1].tokens - a[1].tokens);
    const total = all.reduce((s, [, t]) => s + t.tokens, 0);
    const rows = all.slice(0, TOP).map(([k, t]) => ({ key: k, ...t }));
    const rest = all.slice(TOP);
    if (rest.length) rows.push({ key: `Outras (${rest.length})`, calls: rest.reduce((s, [, t]) => s + t.calls, 0), tokens: rest.reduce((s, [, t]) => s + t.tokens, 0) });
    return { rows, total, repeatReads, repeatTokens };
  }, [days, ledger]);

  const saved = shell ? Math.max(0, shell.bytesIn - shell.bytesOut) / 4 : 0;

  return (
    <section aria-labelledby="ctx-t" className={styles.block}>
      <div>
        <h2 id="ctx-t" className={styles.h2}>O que ocupou o contexto</h2>
        <p className={styles.muted}>
          Quanto o resultado de cada ferramenta pôs na conversa dos agentes (estimativa pelo tamanho). Tudo isso volta ao modelo a cada mensagem, até a conversa ser compactada.
        </p>
      </div>
      {total === 0 ? (
        <p className={styles.muted}>Nada registrado neste período: conforme os agentes usam ferramentas, elas aparecem aqui.</p>
      ) : (
        <table className={styles.ctxTable}>
          <caption className={styles.srOnly}>Tokens estimados por ferramenta no período</caption>
          <thead>
            <tr>
              <th scope="col">Ferramenta</th>
              <th scope="col">Usos</th>
              <th scope="col">Tokens</th>
              <th scope="col">Parte</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.key}</th>
                <td>{r.calls}</td>
                <td>~{tok(r.tokens)}</td>
                <td>
                  <span className={styles.ctxBar} aria-hidden="true">
                    <span style={{ width: `${(r.tokens / total) * 100}%` }} />
                  </span>
                  {pct((r.tokens / total) * 100)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className={styles.tgrid}>
        <div>
          <dt>Leituras repetidas de arquivo que não mudou</dt>
          <dd>
            {repeatReads} · ~{tok(repeatTokens)}
          </dd>
        </div>
        <div>
          <dt>Comandos que passaram pelo filtro do terminal</dt>
          <dd>{shell ? shell.commands : '–'}</dd>
        </div>
        <div>
          <dt>Tokens poupados pelo filtro do terminal</dt>
          <dd>
            ~{tok(saved)}
            {shell && shell.bytesIn > 0 ? ` · ${pct((100 * (shell.bytesIn - shell.bytesOut)) / shell.bytesIn)}` : ''}
          </dd>
        </div>
        <div>
          <dt>Segredos do Cofre escondidos da saída</dt>
          <dd>{shell ? shell.redacted : '–'}</dd>
        </div>
      </dl>
    </section>
  );
}
