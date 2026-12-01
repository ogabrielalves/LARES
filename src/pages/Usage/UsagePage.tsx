import { useMemo, useState } from 'react';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { AppRail } from '@/components/organisms/AppRail';
import { localDay } from '@/services/deepseek';
import { useUsageStore, type DayUsage } from '@/stores/usageStore';
import { ContextUse } from './parts/ContextUse';
import { Limits } from './parts/Limits';
import styles from './UsagePage.module.css';

type Range = '7' | 'mes';

const money = (n: number) => (n > 0 && n < 0.01 ? '< 0,01' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const tok = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi` : n >= 1000 ? `${Math.round(n / 1000)} mil` : String(Math.round(n));
const pct1 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Dias do período, do mais antigo para hoje (AAAA-MM-DD). */
function rangeDays(range: Range, now = new Date()): string[] {
  const out: string[] = [];
  const start = range === '7' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6) : new Date(now.getFullYear(), now.getMonth(), 1);
  for (const d = new Date(start); d <= now; d.setDate(d.getDate() + 1)) out.push(localDay(d));
  return out;
}

const dayNum = (day: string) => Number(day.slice(8));
const dayLabel = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  return `${d.getDate()} de ${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}.`;
};
const tokensOf = (u: DayUsage) => u.input + u.output + u.cacheCreation;

/** Escala "redonda" para o eixo do gráfico. */
function niceStep(max: number): number {
  const raw = (max || 0.04) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
}

/** Uso: custo por agente, custo diário, totais de tokens, cotas do Claude e do ChatGPT e saldo da DeepSeek. */
export function UsagePage() {
  const days = useUsageStore((s) => s.days);
  const agentsMeta = useUsageStore((s) => s.agents);
  const [range, setRange] = useState<Range>('mes');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [table, setTable] = useState(false);

  const list = useMemo(() => rangeDays(range), [range]);
  const monthName = new Date().toLocaleDateString('pt-BR', { month: 'long' });

  // Agentes com algum uso no período, do mais caro para o mais barato. Cada um ganha uma cor da série.
  const agents = useMemo(() => {
    const sum = new Map<string, { cost: number; tokens: number }>();
    for (const day of list)
      for (const [id, u] of Object.entries(days[day] ?? {})) {
        const cur = sum.get(id) ?? { cost: 0, tokens: 0 };
        sum.set(id, { cost: cur.cost + u.cost, tokens: cur.tokens + tokensOf(u) });
      }
    return [...sum.entries()]
      .filter(([, v]) => v.cost > 0 || v.tokens > 0)
      .sort((a, b) => b[1].cost - a[1].cost || b[1].tokens - a[1].tokens)
      .map(([id, v], i) => ({ id, ...v, meta: agentsMeta[id], color: `var(--series-${(i % 8) + 1})` }));
  }, [list, days, agentsMeta]);

  const grand = agents.reduce((s, a) => s + a.cost, 0);
  const shown = agents.filter((a) => !hidden[a.id]);
  const dayCost = (day: string, ids = shown) => ids.reduce((s, a) => s + (days[day]?.[a.id]?.cost ?? 0), 0);
  const maxDay = Math.max(0, ...list.map((d) => dayCost(d)));
  const step = niceStep(maxDay);
  const ymax = step * Math.max(1, Math.ceil(maxDay / step));
  const ticks = Array.from({ length: Math.round(ymax / step) }, (_, k) => step * (k + 1));
  const isWeek = range === '7';
  const lastDay = list[list.length - 1];
  const showLabel = (day: string, i: number) => isWeek || i === 0 || day === lastDay || (dayNum(day) % 6 === 0 && list.length - i > 4);

  const totals = useMemo(() => {
    const t = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0, userMsgs: 0, doneMsgs: 0 };
    for (const day of list)
      for (const u of Object.values(days[day] ?? {})) {
        t.input += u.input;
        t.output += u.output;
        t.cacheRead += u.cacheRead;
        t.cacheCreation += u.cacheCreation;
        t.userMsgs += u.userMsgs;
        t.doneMsgs += u.doneMsgs;
      }
    const noCache = t.input + t.output + t.cacheCreation;
    return [
      ['Tokens sem leituras de cache', tok(noCache)],
      ['Tokens processados com leituras de cache', tok(noCache + t.cacheRead)],
      ['Entrada em cache', tok(t.cacheRead)],
      ['Entrada sem cache', tok(t.input)],
      ['Criação de cache', tok(t.cacheCreation)],
      ['Saída', tok(t.output)],
      ['Mensagens do usuário', String(t.userMsgs)],
      ['Mensagens concluídas do assistente', String(t.doneMsgs)],
    ];
  }, [list, days]);

  const engines = new Set(agents.map((a) => a.meta?.engine ?? 'claude'));
  const subtitle = [
    `${agents.length} ${agents.length === 1 ? 'agente' : 'agentes'}`,
    engines.has('claude') ? 'Claude: estimativa pelo preço da API' : '',
    engines.has('deepseek') ? 'DeepSeek: pela queda do saldo' : '',
    engines.has('chatgpt') ? 'ChatGPT: cota da conta' : '',
    engines.has('opencode') ? 'OpenCode: custo informado por ele' : '',
    'USD',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={styles.window}>
      <AppRail active="usage" />
      <main className={styles.main}>
        <div className={styles.inner}>
          <div className={styles.top} data-tauri-drag-region>
            <h1 className={styles.title}>Uso</h1>
            <span className={styles.subtitle}>Quanto cada agente já consumiu</span>
            <div role="group" aria-label="Período" className={styles.seg}>
              {(
                [
                  ['7', '7 dias'],
                  ['mes', monthName.charAt(0).toUpperCase() + monthName.slice(1)],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={range === k} className={range === k ? styles.segOn : ''} onClick={() => setRange(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.ugrid}>
            <section aria-label="Custo por agente" className={styles.costCol}>
              <div>
                <div className={styles.total}>US$ {money(grand)}</div>
                <div className={styles.totalSub}>{agents.length ? subtitle : 'Nenhum gasto registrado neste período'}</div>
              </div>
              <div className={styles.agentList}>
                {agents.map((a) => {
                  const on = !hidden[a.id];
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={styles.arow}
                      aria-pressed={on}
                      title={on ? `Ocultar ${a.meta?.name ?? 'agente'} do gráfico` : `Mostrar ${a.meta?.name ?? 'agente'} no gráfico`}
                      style={{ opacity: on ? 1 : 0.5 }}
                      onClick={() => setHidden((h) => ({ ...h, [a.id]: on }))}
                    >
                      <span className={styles.arowTop}>
                        <span className={styles.dot} style={{ borderColor: a.color, background: on ? a.color : 'transparent' }} aria-hidden="true" />
                        <EngineIcon engine={a.meta?.engine ?? 'claude'} size={18} />
                        <span className={styles.aname}>{a.meta?.name ?? 'Agente'}</span>
                        <span className={styles.acost}>{a.meta?.engine === 'chatgpt' && a.cost === 0 ? 'Cota da conta' : `US$ ${money(a.cost)}`}</span>
                      </span>
                      <span className={styles.ameta}>
                        {grand > 0 ? `${pct1((a.cost / grand) * 100)}% do custo conhecido · ` : ''}
                        {tok(a.tokens)} tokens
                      </span>
                    </button>
                  );
                })}
                {agents.length === 0 && <p className={styles.muted}>O registro começa a partir desta versão: conforme os agentes trabalham, o custo e os tokens de cada um aparecem aqui.</p>}
              </div>
            </section>

            <section aria-label="Custo diário" className={styles.chartCol}>
              <div className={styles.chartHead}>
                <h2 className={styles.h2}>Custo diário</h2>
                <button type="button" className={styles.textBtn} aria-expanded={table} onClick={() => setTable((v) => !v)}>
                  {table ? 'Ocultar dados diários' : 'Ver dados diários'}
                </button>
              </div>
              <div className={styles.chart}>
                <div className={styles.yAxis} aria-hidden="true">
                  {ticks.map((v) => (
                    <span key={v} style={{ bottom: `${(v / ymax) * 100}%` }}>US$ {money(v)}</span>
                  ))}
                </div>
                <div role="img" aria-label={`Gráfico de barras empilhadas com o custo diário por agente. Total no período: US$ ${money(grand)}.`} className={styles.plot}>
                  {ticks.map((v) => (
                    <div key={v} className={styles.gridLine} style={{ bottom: `${(v / ymax) * 100}%` }} aria-hidden="true" />
                  ))}
                  <div className={styles.bars} style={{ gap: isWeek ? 14 : 5 }}>
                    {list.map((day, i) => {
                      const tot = dayCost(day);
                      const segs = shown.filter((a) => (days[day]?.[a.id]?.cost ?? 0) > 0);
                      return (
                        <div key={day} className={styles.barSlot} style={{ maxWidth: isWeek ? 44 : 22 }}>
                          <div className={styles.barCol} style={{ height: `${(tot / ymax) * 100}%` }}>
                            {segs.map((a, n) => (
                              <div
                                key={a.id}
                                style={{
                                  height: `${((days[day]?.[a.id]?.cost ?? 0) / tot) * 100}%`,
                                  background: a.color,
                                  borderRadius: n === segs.length - 1 ? '3px 3px 0 0' : 0,
                                }}
                              />
                            ))}
                          </div>
                          <div className={styles.tip} role="tooltip" style={{ bottom: `calc(${(tot / ymax) * 100}% + 8px)` }}>
                            {dayLabel(day)} · US$ {money(tot)}
                          </div>
                          {showLabel(day, i) && <span className={styles.xLabel}>{isWeek ? dayNum(day) : dayLabel(day)}</span>}
                        </div>
                      );
                    })}
                  </div>
                  {grand === 0 && <div className={styles.chartEmpty}>Sem custo registrado neste período.</div>}
                </div>
              </div>

              {table && (
                <div className={styles.tableBox}>
                  <table>
                    <caption className={styles.srOnly}>Custo diário por agente, em dólares</caption>
                    <thead>
                      <tr>
                        <th scope="col" style={{ textAlign: 'left' }}>Data</th>
                        {agents.map((a) => (
                          <th key={a.id} scope="col">{a.meta?.name ?? 'Agente'}</th>
                        ))}
                        <th scope="col">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...list].reverse().map((day) => (
                        <tr key={day}>
                          <th scope="row">{day.slice(8)}/{day.slice(5, 7)}</th>
                          {agents.map((a) => (
                            <td key={a.id}>{money(days[day]?.[a.id]?.cost ?? 0)}</td>
                          ))}
                          <td className={styles.tdTotal}>{money(dayCost(day, agents))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section aria-labelledby="totais-t" className={styles.block}>
            <h2 id="totais-t" className={styles.h2}>Totais</h2>
            <dl className={styles.tgrid}>
              {totals.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <ContextUse days={list} since={new Date(`${list[0]}T00:00:00`).getTime()} />

          <Limits />
        </div>
      </main>
    </div>
  );
}
