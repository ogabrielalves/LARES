import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { AppRail } from '@/components/organisms/AppRail';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { localDay } from '@/services/deepseek';
import { useUsageStore, type DayUsage } from '@/stores/usageStore';
import type { Engine } from '@/types/agent';
import { clock } from '@/utils/chat';
import { ContextUse } from './parts/ContextUse';
import { Limits } from './parts/Limits';
import styles from './UsagePage.module.css';

type Range = '7' | 'mes';

const money = (n: number) => (n > 0 && n < 0.01 ? '< 0,01' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const tok = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi` : n >= 1000 ? `${Math.round(n / 1000)} mil` : String(Math.round(n));
const pct0 = (n: number) => Math.round(n).toLocaleString('pt-BR');
const pct1 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

const PROVIDERS: { engine: Engine; name: string; color: string }[] = [
  { engine: 'claude', name: 'Claude', color: 'var(--series-4)' },
  { engine: 'deepseek', name: 'DeepSeek', color: 'var(--series-1)' },
  { engine: 'chatgpt', name: 'ChatGPT', color: 'var(--series-3)' },
  { engine: 'opencode', name: 'OpenCode', color: 'var(--series-2)' },
  { engine: 'cursor', name: 'Cursor', color: 'var(--muted)' },
];

function daysBetween(start: Date, end: Date): string[] {
  const out: string[] = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) out.push(localDay(d));
  return out;
}

function rangeDays(range: Range, now = new Date()): string[] {
  const start = range === '7' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6) : new Date(now.getFullYear(), now.getMonth(), 1);
  return daysBetween(start, now);
}

function previousDays(range: Range, now = new Date()): string[] {
  if (range === '7') return daysBetween(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13), new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
  const lastOfPrev = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  return daysBetween(new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), lastOfPrev)));
}

const dayNum = (day: string) => Number(day.slice(8));
const dayLabel = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  return `${d.getDate()} de ${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}.`;
};
const tokensOf = (u: DayUsage) => u.input + u.output + u.cacheCreation;

function niceStep(max: number): number {
  const raw = (max || 0.04) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
}

function ResetDialog({ total, providers, onCancel, onConfirm }: { total: number; providers: string[]; onCancel: () => void; onConfirm: () => void }) {
  return createPortal(
    <ModalLayout titleId="uso-zerar-titulo" maxWidth={440} role="alertdialog" onClose={onCancel}>
      <div className={styles.dialog}>
        <span className={styles.dialogIcon} aria-hidden="true">
          <Icon name="replay" size={22} />
        </span>
        <div>
          <h2 id="uso-zerar-titulo" className={styles.dialogTitle}>Zerar as métricas de uso?</h2>
          <p className={styles.dialogText}>
            O histórico de custo, tokens e mensagens de todos os provedores será apagado e a contagem recomeça do zero. Limites da assinatura e saldos não são alterados.
          </p>
        </div>
        <div className={styles.dialogInfo}>
          <span>
            Será apagado: <b>US$ {money(total)}</b> em custos estimados
          </span>
          {providers.length > 0 && <span>Provedores: {providers.join(', ').replace(/, ([^,]*)$/, ' e $1')}</span>}
        </div>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.ghostBtn} onClick={onCancel} autoFocus>
            Cancelar
          </button>
          <button type="button" className={styles.dangerBtn} onClick={onConfirm}>
            Zerar métricas
          </button>
        </div>
      </div>
    </ModalLayout>,
    document.body,
  );
}

export function UsagePage() {
  const days = useUsageStore((s) => s.days);
  const agentsMeta = useUsageStore((s) => s.agents);
  const lastReset = useUsageStore((s) => s.lastReset);
  const reset = useUsageStore((s) => s.reset);
  const undoReset = useUsageStore((s) => s.undoReset);
  const [range, setRange] = useState<Range>('mes');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [table, setTable] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const list = useMemo(() => rangeDays(range), [range]);
  const prevList = useMemo(() => previousDays(range), [range]);
  const now = new Date();
  const monthName = now.toLocaleDateString('pt-BR', { month: 'long' });
  const engineOf = (id: string): Engine => agentsMeta[id]?.engine ?? 'claude';

  const byDay = useMemo(() => {
    const out: Record<string, Record<Engine, number>> = {};
    for (const [day, byAgent] of Object.entries(days)) {
      const row = { claude: 0, deepseek: 0, chatgpt: 0, opencode: 0, cursor: 0 } as Record<Engine, number>;
      for (const [id, u] of Object.entries(byAgent)) row[engineOf(id)] = (row[engineOf(id)] ?? 0) + u.cost;
      out[day] = row;
    }
    return out;
  }, [days, agentsMeta]);

  const providers = useMemo(() => {
    const sum = new Map<Engine, { cost: number; tokens: number }>();
    for (const day of list)
      for (const [id, u] of Object.entries(days[day] ?? {})) {
        const e = engineOf(id);
        const cur = sum.get(e) ?? { cost: 0, tokens: 0 };
        sum.set(e, { cost: cur.cost + u.cost, tokens: cur.tokens + tokensOf(u) });
      }
    return PROVIDERS.map((p) => ({ ...p, ...(sum.get(p.engine) ?? { cost: 0, tokens: 0 }) }))
      .filter((p) => p.cost > 0 || p.tokens > 0)
      .sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
  }, [list, days, agentsMeta]);

  const grand = providers.reduce((s, p) => s + p.cost, 0);
  const prevTotal = prevList.reduce((s, d) => s + Object.values(byDay[d] ?? {}).reduce((a, b) => a + b, 0), 0);
  const delta = prevTotal > 0 ? ((grand - prevTotal) / prevTotal) * 100 : null;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const projection = range === 'mes' ? (grand / now.getDate()) * daysInMonth : (grand / 7) * daysInMonth;

  const shown = providers.filter((p) => !hidden[p.engine]);
  const dayCost = (day: string, ps = shown) => ps.reduce((s, p) => s + (byDay[day]?.[p.engine] ?? 0), 0);
  const maxDay = Math.max(0, ...list.map((d) => dayCost(d)));
  const maxAll = Math.max(0, ...list.map((d) => dayCost(d, providers)));
  const step = niceStep(maxDay);
  const ymax = step * Math.max(1, Math.ceil(maxDay / step));
  const ticks = Array.from({ length: Math.round(ymax / step) }, (_, k) => step * (k + 1));
  const isWeek = range === '7';
  const lastDay = list[list.length - 1];
  const showLabel = (day: string, i: number) => isWeek || i === 0 || day === lastDay || (dayNum(day) % 6 === 0 && list.length - i > 4);

  const t = useMemo(() => {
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
    return t;
  }, [list, days]);
  const noCache = t.input + t.output + t.cacheCreation;
  const totals: [string, string][] = [
    ['Tokens sem leituras de cache', tok(noCache)],
    ['Tokens processados com leituras de cache', tok(noCache + t.cacheRead)],
    ['Entrada em cache', tok(t.cacheRead)],
    ['Entrada sem cache', tok(t.input)],
    ['Criação de cache', tok(t.cacheCreation)],
    ['Saída', tok(t.output)],
    ['Mensagens do usuário', String(t.userMsgs)],
    ['Mensagens concluídas do assistente', String(t.doneMsgs)],
  ];
  const split = [
    { name: 'Entrada em cache', v: t.cacheRead, color: 'var(--series-1)' },
    { name: 'Entrada sem cache', v: t.input, color: 'var(--series-2)' },
    { name: 'Saída', v: t.output, color: 'var(--series-4)' },
  ];
  const splitSum = split.reduce((s, x) => s + x.v, 0);

  const kpis: { label: string; value: string; icon: IconName; tone: string }[] = [
    { label: 'Tokens processados', value: tok(noCache + t.cacheRead), icon: 'bolt', tone: 'blue' },
    { label: 'Mensagens enviadas', value: String(t.userMsgs), icon: 'chat', tone: 'purple' },
    { label: 'Custo médio por dia', value: `US$ ${money(grand / list.length)}`, icon: 'trend', tone: 'green' },
    { label: 'Dia mais caro', value: `US$ ${money(maxAll)}`, icon: 'star', tone: 'amber' },
  ];

  const sources = [
    providers.some((p) => p.engine === 'claude') ? 'Claude: estimativa pelo preço da API' : '',
    providers.some((p) => p.engine === 'deepseek') ? 'DeepSeek: pela queda do saldo' : '',
    providers.some((p) => p.engine === 'chatgpt') ? 'ChatGPT: cota da conta' : '',
    providers.some((p) => p.engine === 'opencode') ? 'OpenCode: custo informado por ele' : '',
    'USD',
  ]
    .filter(Boolean)
    .join(' · ');

  const allTotal = Object.values(byDay).reduce((s, row) => s + Object.values(row).reduce((a, b) => a + b, 0), 0);
  const allProviders = PROVIDERS.filter((p) => Object.values(byDay).some((row) => row[p.engine] > 0)).map((p) => p.name);
  const resetAt = lastReset ? `${new Date(lastReset.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${clock(lastReset.at)}` : '';

  return (
    <div className={styles.window}>
      <AppRail active="usage" />
      <main className={styles.main}>
        <div className={styles.inner}>
          <div className={styles.top} data-tauri-drag-region>
            <h1 className={styles.title}>Uso</h1>
            <span className={styles.subtitle}>Quanto cada provedor de IA já consumiu</span>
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
            <button type="button" className={styles.resetBtn} onClick={() => setConfirmReset(true)}>
              <Icon name="replay" size={15} />
              Zerar métricas
            </button>
          </div>

          {lastReset && (
            <div className={styles.banner} role="status">
              <Icon name="replay" size={18} />
              <span className={styles.bannerStrong}>Métricas zeradas em {resetAt}.</span>
              <span>O uso passa a ser contado a partir de agora. Limites e saldos não mudaram.</span>
              <button type="button" className={styles.bannerBtn} onClick={undoReset}>
                Desfazer
              </button>
            </div>
          )}

          <div className={styles.hgrid}>
            <section aria-label="Custo total" className={styles.hero}>
              <div className={styles.heroGlow} aria-hidden="true" />
              <div className={styles.heroHead}>
                <span className={styles.heroLabel}>Custo no período</span>
                {delta !== null && Math.round(delta) !== 0 && (
                  <span className={styles.delta} data-dir={delta > 0 ? 'up' : 'down'}>
                    <Icon name={delta > 0 ? 'arrowUpRight' : 'arrowDownLeft'} size={11} strokeWidth={3} />
                    {pct0(Math.abs(delta))}% vs. período anterior
                  </span>
                )}
              </div>
              <div className={styles.total}>US$ {money(grand)}</div>
              {providers.length > 0 ? (
                <div className={styles.share}>
                  <div role="img" aria-label="Divisão do custo entre os provedores" className={styles.shareBar}>
                    {providers.map((p) => (
                      <div key={p.engine} title={`${p.name} · US$ ${money(p.cost)}`} style={{ flex: `${Math.max(p.cost, 0.0001)} 1 0`, background: p.color }} />
                    ))}
                  </div>
                  <div className={styles.legend}>
                    {providers.map((p) => (
                      <span key={p.engine}>
                        <i style={{ background: p.color }} />
                        {p.name} · {grand > 0 ? pct0((p.cost / grand) * 100) : 0}%
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className={styles.muted}>Nenhum gasto registrado neste período.</p>
              )}
              <div className={styles.heroFoot}>
                <span>{sources}</span>
                <span className={styles.pushRight}>
                  Projeção do mês: <b>US$ {money(projection)}</b>
                </span>
              </div>
            </section>

            <div className={styles.kpis}>
              {kpis.map((k) => (
                <div key={k.label} className={styles.kpi}>
                  <span className={styles.kpiIcon} data-tone={k.tone} aria-hidden="true">
                    <Icon name={k.icon} size={18} />
                  </span>
                  <div>
                    <div className={styles.kpiLabel}>{k.label}</div>
                    <div className={styles.kpiValue}>{k.value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.ugrid}>
            <section aria-label="Custo diário" className={`${styles.panel} ${styles.chartPanel}`}>
              <div className={styles.chartHead}>
                <h2 className={styles.h2}>Custo diário</h2>
                <div className={styles.chips}>
                  {providers.map((p) => {
                    const on = !hidden[p.engine];
                    return (
                      <button
                        key={p.engine}
                        type="button"
                        className={styles.chip}
                        data-on={on || undefined}
                        aria-pressed={on}
                        title={on ? `Ocultar ${p.name} do gráfico` : `Mostrar ${p.name} no gráfico`}
                        onClick={() => setHidden((h) => ({ ...h, [p.engine]: on }))}
                      >
                        <i style={{ borderColor: p.color, background: on ? p.color : 'transparent' }} />
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className={styles.chart}>
                <div className={styles.yAxis} aria-hidden="true">
                  {ticks.map((v) => (
                    <span key={v} style={{ bottom: `${(v / ymax) * 100}%` }}>US$ {money(v)}</span>
                  ))}
                </div>
                <div role="img" aria-label={`Gráfico de barras empilhadas com o custo diário por provedor. Total no período: US$ ${money(grand)}.`} className={styles.plot}>
                  {ticks.map((v) => (
                    <div key={v} className={styles.gridLine} style={{ bottom: `${(v / ymax) * 100}%` }} aria-hidden="true" />
                  ))}
                  <div className={styles.bars} style={{ gap: isWeek ? 14 : 5 }}>
                    {list.map((day, i) => {
                      const tot = dayCost(day);
                      const segs = shown.filter((p) => (byDay[day]?.[p.engine] ?? 0) > 0);
                      return (
                        <div key={day} className={styles.barSlot} style={{ maxWidth: isWeek ? 44 : 22 }}>
                          <div className={styles.barCol} style={{ height: `${(tot / ymax) * 100}%` }}>
                            {segs.map((p, n) => (
                              <div
                                key={p.engine}
                                style={{
                                  height: `${((byDay[day]?.[p.engine] ?? 0) / tot) * 100}%`,
                                  background: p.color,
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
                  {grand === 0 && (
                    <div className={styles.chartEmpty}>
                      <strong>Sem uso registrado</strong>
                      Os custos voltam a aparecer conforme os agentes trabalharem.
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.tableWrap}>
                <button type="button" className={styles.tableToggle} aria-expanded={table} onClick={() => setTable((v) => !v)}>
                  <Icon name="chevronDown" size={14} strokeWidth={2.4} style={{ transform: `rotate(${table ? 180 : 0}deg)`, transition: 'transform .2s' }} />
                  {table ? 'Ocultar dados diários' : 'Ver dados diários'}
                </button>
                {table && (
                  <div className={styles.tableBox}>
                    <table>
                      <caption className={styles.srOnly}>Custo diário por provedor, em dólares</caption>
                      <thead>
                        <tr>
                          <th scope="col" style={{ textAlign: 'left' }}>Data</th>
                          {providers.map((p) => (
                            <th key={p.engine} scope="col">{p.name}</th>
                          ))}
                          <th scope="col">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...list].reverse().map((day) => (
                          <tr key={day}>
                            <th scope="row">{day.slice(8)}/{day.slice(5, 7)}</th>
                            {providers.map((p) => (
                              <td key={p.engine}>{money(byDay[day]?.[p.engine] ?? 0)}</td>
                            ))}
                            <td className={styles.tdTotal}>{money(dayCost(day, providers))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            <section aria-label="Ranking de provedores" className={`${styles.panel} ${styles.rank}`}>
              <h2 className={styles.h2}>Por provedor</h2>
              {providers.length === 0 && <p className={styles.muted}>Conforme os agentes trabalham, o custo e os tokens de cada provedor aparecem aqui.</p>}
              {providers.map((p) => {
                const share = grand > 0 ? (p.cost / grand) * 100 : 0;
                return (
                  <div key={p.engine} className={styles.rankRow} style={{ opacity: hidden[p.engine] ? 0.5 : 1 }}>
                    <div className={styles.rankTop}>
                      <span className={styles.rankLogo} aria-hidden="true">
                        <EngineIcon engine={p.engine} size={17} />
                      </span>
                      <div className={styles.rankText}>
                        <div className={styles.rankName}>{p.name}</div>
                        <div className={styles.rankSub}>{tok(p.tokens)} tokens</div>
                      </div>
                      <span className={styles.rankCost}>{p.engine === 'chatgpt' && p.cost === 0 ? 'Cota da conta' : `US$ ${money(p.cost)}`}</span>
                    </div>
                    <div className={styles.rankBarRow}>
                      <div className={styles.rankBar}>
                        <div style={{ width: `${share}%`, background: p.color }} />
                      </div>
                      <span className={styles.rankPct}>{pct1(share)}%</span>
                    </div>
                  </div>
                );
              })}
            </section>
          </div>

          <Limits />

          <section aria-labelledby="totais-t" className={`${styles.panel} ${styles.totalsPanel}`}>
            <div className={styles.chartHead}>
              <h2 id="totais-t" className={styles.h2}>Tokens e mensagens</h2>
              <span className={styles.pushRight}>No período selecionado</span>
            </div>
            <div role="img" aria-label="Proporção entre entrada em cache, entrada sem cache e saída" className={styles.shareBar}>
              {split.map((s) => (
                <div key={s.name} title={`${s.name} · ${tok(s.v)}`} style={{ flex: `${splitSum ? Math.max(s.v, 0.0001) : 1} 1 0`, background: splitSum ? s.color : 'var(--border)' }} />
              ))}
            </div>
            <div className={styles.legend}>
              {split.map((s) => (
                <span key={s.name}>
                  <i style={{ background: s.color }} />
                  {s.name} · {splitSum ? pct0((s.v / splitSum) * 100) : 0}%
                </span>
              ))}
            </div>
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
        </div>
      </main>
      {confirmReset && (
        <ResetDialog
          total={allTotal}
          providers={allProviders}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            reset();
            setConfirmReset(false);
          }}
        />
      )}
    </div>
  );
}
