import { useCallback, useEffect, useState } from 'react';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { codexUsage, type CodexLimit } from '@/services/codex';
import { cursorUsage, type CursorUsage } from '@/services/cursor';
import { claudeUsage, enginesStatus, errorMessage } from '@/services/agents';
import { currencySymbol, deepseekKeyReady, deepseekUsage, formatMoney, openDeepseekSite, type DeepseekUsage } from '@/services/deepseek';
import { useQuotaStore } from '@/stores/quotaStore';
import { clock } from '@/utils/chat';
import { parseClaudeUsage, type ClaudeLimit, type UsageBlock } from '@/utils/claudeUsage';
import { quotaColor } from '@/utils/usage';
import styles from '../UsagePage.module.css';

const DEEPSEEK_BLUE = '#4D6BFE';

/** "Renova às 14:30 · em 3h" ou "Renova segunda, 30/11 · em 3 dias". */
export function renewLabel(resetsAtSec: number, now = Date.now()): string {
  const at = new Date(resetsAtSec * 1000);
  const ms = at.getTime() - now;
  if (ms <= 0) return 'Renovando agora';
  const min = Math.round(ms / 60000);
  const hours = Math.round(min / 60);
  if (hours < 24) {
    const time = at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Renova às ${time} · em ${min < 60 ? `${min} min` : `${hours}h`}`;
  }
  const weekday = at.toLocaleDateString('pt-BR', { weekday: 'long' }).split('-')[0];
  const date = at.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const days = Math.round(ms / 86_400_000);
  return `Renova ${weekday}, ${date} · em ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

type ClaudeState = { kind: 'loading' } | { kind: 'err'; text: string } | { kind: 'ok'; limits: ClaudeLimit[]; blocks: UsageBlock[]; at: number };
type CodexState = { kind: 'loading' } | { kind: 'off' } | { kind: 'err'; text: string } | { kind: 'ok'; limits: CodexLimit[]; at: number };

function codexWindowLabel({ name, minutes }: CodexLimit): string {
  const duration = !minutes ? 'Limite de uso' : minutes % 1440 === 0
    ? `${minutes / 1440} ${minutes === 1440 ? 'dia' : 'dias'}`
    : minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;
  return name ? `${name} · ${duration}` : duration;
}

type CursorState = { kind: 'loading' } | { kind: 'off' } | { kind: 'err'; text: string } | { kind: 'ok'; data: CursorUsage; at: number };

const usd = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'USD' });

type DsState = { kind: 'loading' } | { kind: 'nokey' } | { kind: 'err'; text: string } | { kind: 'ok'; data: DeepseekUsage };

const CIRC = 2 * Math.PI * 44;

function LimitRing({ l, small = false }: { l: { label: string; pct: number; resetsAt: number | null; resetsText: string }; small?: boolean }) {
  const pct = Math.max(0, Math.min(100, Math.round(l.pct)));
  const size = small ? 84 : 104;
  return (
    <div className={`${styles.ringTile} ${small ? styles.ringSmall : ''}`}>
      <div role="progressbar" aria-label={l.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={styles.ring} style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox="0 0 104 104" aria-hidden="true">
          <circle cx="52" cy="52" r="44" fill="none" stroke="var(--border)" strokeWidth={small ? 10 : 9} />
          <circle
            className={styles.ringArc}
            cx="52"
            cy="52"
            r="44"
            fill="none"
            stroke={quotaColor(pct)}
            strokeWidth={small ? 10 : 9}
            strokeLinecap="round"
            strokeDasharray={`${((CIRC * pct) / 100).toFixed(1)} ${CIRC.toFixed(1)}`}
            style={{ ['--c' as string]: CIRC.toFixed(1) }}
          />
        </svg>
        <span className={styles.ringPct}>{pct}%</span>
      </div>
      <div>
        <div className={styles.ringName}>{l.label}</div>
        <div className={styles.ringLeft}>{100 - pct}% restante</div>
        <div className={styles.ringRenew}>{l.resetsAt ? renewLabel(l.resetsAt) : l.resetsText ? `Renova ${l.resetsText}` : ''}</div>
      </div>
    </div>
  );
}

function Rings({ items }: { items: { key: string; label: string; pct: number; resetsAt: number | null; resetsText: string }[] }) {
  const small = items.length > 2;
  return (
    <div className={styles.rings} style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 3)}, minmax(0, 1fr))` }}>
      {items.map((l) => (
        <LimitRing key={l.key} l={l} small={small} />
      ))}
    </div>
  );
}

/** Limites e saldo: cotas do Claude e ChatGPT e saldo da DeepSeek. Atualiza ao abrir a tela. */
export function Limits() {
  const [claude, setClaude] = useState<ClaudeState>({ kind: 'loading' });
  const [ds, setDs] = useState<DsState>({ kind: 'loading' });
  const [codex, setCodex] = useState<CodexState>({ kind: 'loading' });
  const [cursor, setCursor] = useState<CursorState>({ kind: 'loading' });
  const fiveHour = useQuotaStore((s) => s.fiveHour);
  const sevenDay = useQuotaStore((s) => s.sevenDay);

  const loadClaude = useCallback(async () => {
    setClaude((c) => (c.kind === 'ok' ? c : { kind: 'loading' }));
    try {
      const u = parseClaudeUsage(await claudeUsage());
      if (u.limits.length === 0) throw new Error('Não entendi a resposta do Claude Code.');
      setClaude({ kind: 'ok', limits: u.limits, blocks: u.blocks, at: Date.now() });
      // Mantém o resto do app (ilha, dock) com a mesma cota.
      const win = (key: string) => {
        const l = u.limits.find((x) => x.key === key);
        return l && l.resetsAt ? { utilization: l.pct / 100, resetsAt: l.resetsAt } : null;
      };
      useQuotaStore.getState().set(win('session'), win('week (all models)') ?? win('week'));
    } catch (e) {
      setClaude({ kind: 'err', text: e instanceof Error ? e.message : errorMessage(e) });
    }
  }, []);

  const loadDs = useCallback(async () => {
    setDs((d) => (d.kind === 'ok' ? d : { kind: 'loading' }));
    try {
      if (!(await deepseekKeyReady())) return setDs({ kind: 'nokey' });
      setDs({ kind: 'ok', data: await deepseekUsage() });
    } catch (e) {
      setDs({ kind: 'err', text: errorMessage(e) });
    }
  }, []);

  const loadCodex = useCallback(async () => {
    setCodex({ kind: 'loading' });
    try {
      // Sem o Codex conectado, o cartão nem aparece.
      if (!(await enginesStatus()).chatgpt) {
        setCodex({ kind: 'off' });
        return;
      }
      setCodex({ kind: 'ok', limits: await codexUsage(), at: Date.now() });
    } catch (e) {
      setCodex({ kind: 'err', text: errorMessage(e) });
    }
  }, []);

  const loadCursor = useCallback(async () => {
    setCursor({ kind: 'loading' });
    try {
      if (!(await enginesStatus()).cursor) {
        setCursor({ kind: 'off' });
        return;
      }
      setCursor({ kind: 'ok', data: await cursorUsage(), at: Date.now() });
    } catch (e) {
      setCursor({ kind: 'err', text: errorMessage(e) });
    }
  }, []);

  const refresh = useCallback(() => {
    void loadCursor();
    void loadClaude();
    void loadDs();
    void loadCodex();
  }, [loadClaude, loadDs, loadCodex, loadCursor]);

  useEffect(refresh, [refresh]);

  const loading = claude.kind === 'loading' || ds.kind === 'loading' || codex.kind === 'loading' || cursor.kind === 'loading';
  const updatedAt = Math.max(claude.kind === 'ok' ? claude.at : 0, codex.kind === 'ok' ? codex.at : 0, cursor.kind === 'ok' ? cursor.at : 0);
  // Sem resposta do /usage: usa a última cota que chegou pelos agentes.
  const fallback = [
    fiveHour && { label: 'Sessão atual (5 h)', pct: fiveHour.utilization * 100, resetsAt: fiveHour.resetsAt, resetsText: '' },
    sevenDay && { label: 'Semana (todos os modelos)', pct: sevenDay.utilization * 100, resetsAt: sevenDay.resetsAt, resetsText: '' },
  ].filter(Boolean) as { label: string; pct: number; resetsAt: number | null; resetsText: string }[];

  return (
    <section aria-labelledby="lim-t" className={styles.block}>
      <div className={styles.blockHead}>
        <h2 id="lim-t" className={styles.h2}>Limites e saldo</h2>
        <span className={styles.updated} role="status">
          {loading ? 'Atualizando…' : updatedAt > 0 ? `Atualizado às ${clock(updatedAt)}` : ''}
        </span>
        <button type="button" className={styles.iconBtn} aria-label="Atualizar limites e saldo" title="Atualizar" disabled={loading} onClick={refresh}>
          {loading ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="replay" size={15} />}
        </button>
      </div>
      <div className={styles.lgrid}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden="true" className={styles.logo}><EngineIcon engine="claude" size={22} /></span>
            <div>
              <div className={styles.cardTitle}>Claude Code</div>
              <div className={styles.cardSub}>Cota da assinatura, dividida entre os agentes Claude</div>
            </div>
          </div>
          {claude.kind === 'ok' && <Rings items={claude.limits} />}
          {claude.kind !== 'ok' && fallback.length > 0 && <Rings items={fallback.map((l) => ({ ...l, key: l.label }))} />}
          {claude.kind === 'loading' && fallback.length === 0 && <p className={styles.muted}>Consultando o Claude Code…</p>}
          {claude.kind === 'err' && (
            <p className={styles.muted} role="alert">
              Não consegui consultar a cota agora ({claude.text}).{fallback.length ? ' Mostrando a última que chegou pelos agentes.' : ''}
            </p>
          )}
          {claude.kind === 'ok' && claude.blocks.length > 0 && (
            <details className={styles.tips}>
              <summary>
                <Icon name="chevron" size={13} />
                O que mais pesa no seu uso
              </summary>
              <p className={styles.tipsNote}>Aproximado, só das sessões deste computador. As partes se sobrepõem.</p>
              {claude.blocks.map((b) => (
                <div key={b.label} className={styles.tipBlock}>
                  <div className={styles.tipHead}>
                    <strong>{b.label}</strong>
                    <span>{b.summary}</span>
                  </div>
                  <ul>
                    {b.tips.map((t, i) => (
                      <li key={i}>
                        <span className={styles.tipPct}>{t.pct != null ? `${t.pct}%` : ''}</span>
                        <span>{t.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </details>
          )}
        </div>

        {codex.kind !== 'off' && <div className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden="true" className={styles.logo}><EngineIcon engine="chatgpt" size={22} /></span>
            <div>
              <div className={styles.cardTitle}>ChatGPT (Codex)</div>
              <div className={styles.cardSub}>Cota da conta conectada ao Codex</div>
            </div>
          </div>
          {codex.kind === 'loading' && <p className={styles.muted}>Consultando o Codex…</p>}
          {codex.kind === 'err' && <p className={styles.muted} role="alert">{codex.text}</p>}
          {codex.kind === 'ok' && codex.limits.length === 0 && (
            <p className={styles.muted}>O Codex não informou limites para esta conta.</p>
          )}
          {codex.kind === 'ok' && codex.limits.length > 0 && (
            <Rings items={codex.limits.map((limit, i) => ({ key: String(i), label: codexWindowLabel(limit), pct: limit.usedPercent, resetsAt: limit.resetsAt, resetsText: '' }))} />
          )}
        </div>}

        {cursor.kind !== 'off' && <div className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden="true" className={styles.logo}><EngineIcon engine="cursor" size={22} /></span>
            <div>
              <div className={styles.cardTitle}>Cursor</div>
              <div className={styles.cardSub}>Cota da conta conectada ao Cursor</div>
            </div>
            {cursor.kind === 'ok' && cursor.data.plan && <span className={styles.kindPill}>{cursor.data.plan}</span>}
          </div>
          {cursor.kind === 'loading' && <p className={styles.muted}>Consultando o Cursor…</p>}
          {cursor.kind === 'err' && <p className={styles.muted} role="alert">{cursor.text}</p>}
          {cursor.kind === 'ok' && cursor.data.limits.length === 0 && <p className={styles.muted}>O Cursor não informou limites para este plano.</p>}
          {cursor.kind === 'ok' && cursor.data.limits.length > 0 && (
            <Rings items={cursor.data.limits.map((l) => ({ key: l.label, label: l.label, pct: l.usedPercent, resetsAt: cursor.data.resetsAt, resetsText: '' }))} />
          )}
          {cursor.kind === 'ok' && !!cursor.data.extraUsed && (
            <p className={styles.muted}>
              Seu gasto extra no ciclo: {usd(cursor.data.extraUsed)}
              {cursor.data.extraLimit ? ` de ${usd(cursor.data.extraLimit)}` : ''}
            </p>
          )}
          {cursor.kind === 'ok' && !!cursor.data.teamUsed && <p className={styles.muted}>Gasto extra da equipe no ciclo: {usd(cursor.data.teamUsed)}</p>}
        </div>}

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden="true" className={styles.logo}><EngineIcon engine="deepseek" size={22} /></span>
            <div>
              <div className={styles.cardTitle}>DeepSeek</div>
              <div className={styles.cardSub}>Saldo pré-pago, cobrado por uso</div>
            </div>
            <span className={styles.kindPill}>Pré-pago</span>
          </div>
          {ds.kind === 'loading' && <p className={styles.muted}>Consultando a DeepSeek…</p>}
          {ds.kind === 'nokey' && <p className={styles.muted}>Cole a chave da DeepSeek em Configurações › Integrações para ver o saldo e o gasto.</p>}
          {ds.kind === 'err' && <p role="alert" className={styles.err}>{ds.text}</p>}
          {ds.kind === 'ok' && <DeepseekNumbers data={ds.data} />}
          <button type="button" className={styles.link} onClick={() => void openDeepseekSite('usage').catch(() => undefined)}>
            Ver no site da DeepSeek
          </button>
        </div>
      </div>
    </section>
  );
}

function DeepseekNumbers({ data }: { data: DeepseekUsage }) {
  const cur = currencySymbol(data.balance.currency);
  const balance = Number(data.balance.total) || 0;
  const spent = data.spentMonth;
  const total = spent + balance;
  const spentPct = total > 0 ? Math.round((spent / total) * 100) : 0;
  return (
    <div className={styles.balance}>
      <div className={styles.balanceTop}>
        <div>
          <div className={styles.statLabel}>Saldo disponível</div>
          <div className={styles.balanceMain} style={data.balance.available ? undefined : { color: 'var(--danger)' }}>
            {cur} {formatMoney(balance)}
          </div>
        </div>
        <div className={styles.balanceSide}>
          <div className={styles.statLabel}>Gasto este mês</div>
          <div className={styles.balanceSideValue}>{cur} {formatMoney(spent)}</div>
        </div>
      </div>
      <div role="progressbar" aria-label="Parte do dinheiro do mês já gasta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={spentPct} className={styles.balanceBar}>
        <div className={styles.fill} style={{ width: `${spentPct}%`, background: DEEPSEEK_BLUE }} />
      </div>
      <div className={styles.limitFoot}>
        <span>{spentPct}% de {cur} {formatMoney(total)} já foi gasto este mês</span>
        <span className={styles.pushRight}>Hoje: {cur} {formatMoney(data.spentToday)}</span>
      </div>
    </div>
  );
}
