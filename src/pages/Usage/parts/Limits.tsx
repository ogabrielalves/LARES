import { useCallback, useEffect, useState } from 'react';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { codexUsage, type CodexLimit } from '@/services/codex';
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

type DsState = { kind: 'loading' } | { kind: 'nokey' } | { kind: 'err'; text: string } | { kind: 'ok'; data: DeepseekUsage };

function LimitRow({ l }: { l: { label: string; pct: number; resetsAt: number | null; resetsText: string } }) {
  const pct = Math.max(0, Math.min(100, Math.round(l.pct)));
  return (
    <div className={styles.limit}>
      <div className={styles.limitHead}>
        <span className={styles.limitName}>{l.label}</span>
        <span className={styles.big}>{pct}%</span>
      </div>
      <div role="progressbar" aria-label={l.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={styles.bar}>
        <div className={styles.fill} style={{ width: `${pct}%`, background: quotaColor(pct) }} />
      </div>
      <div className={styles.limitFoot}>
        <span>{100 - pct}% restante</span>
        <span className={styles.pushRight}>{l.resetsAt ? renewLabel(l.resetsAt) : l.resetsText ? `Renova ${l.resetsText}` : ''}</span>
      </div>
    </div>
  );
}

/** Limites e saldo: cotas do Claude e ChatGPT e saldo da DeepSeek. Atualiza ao abrir a tela. */
export function Limits() {
  const [claude, setClaude] = useState<ClaudeState>({ kind: 'loading' });
  const [ds, setDs] = useState<DsState>({ kind: 'loading' });
  const [codex, setCodex] = useState<CodexState>({ kind: 'loading' });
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

  const refresh = useCallback(() => {
    void loadClaude();
    void loadDs();
    void loadCodex();
  }, [loadClaude, loadDs, loadCodex]);

  useEffect(refresh, [refresh]);

  const loading = claude.kind === 'loading' || ds.kind === 'loading' || codex.kind === 'loading';
  const updatedAt = Math.max(claude.kind === 'ok' ? claude.at : 0, codex.kind === 'ok' ? codex.at : 0);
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
          {claude.kind === 'ok' && claude.limits.map((l) => <LimitRow key={l.key} l={l} />)}
          {claude.kind !== 'ok' && fallback.map((l) => <LimitRow key={l.label} l={l} />)}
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
          {codex.kind === 'ok' && codex.limits.map((limit, i) => (
            <LimitRow key={i} l={{
              label: codexWindowLabel(limit),
              pct: limit.usedPercent,
              resetsAt: limit.resetsAt,
              resetsText: '',
            }} />
          ))}
        </div>}

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden="true" className={styles.logo}><EngineIcon engine="deepseek" size={22} /></span>
            <div>
              <div className={styles.cardTitle}>DeepSeek</div>
              <div className={styles.cardSub}>Saldo pré-pago, cobrado por uso</div>
            </div>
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
    <>
      <div className={styles.stats}>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Gasto este mês</div>
          <div className={styles.big}>{cur} {formatMoney(spent)}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Saldo disponível</div>
          <div className={styles.big} style={data.balance.available ? undefined : { color: 'var(--danger)' }}>
            {cur} {formatMoney(balance)}
          </div>
        </div>
      </div>
      <div className={styles.limit}>
        <div role="progressbar" aria-label="Parte do dinheiro do mês já gasta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={spentPct} className={styles.bar}>
          <div className={styles.fill} style={{ width: `${spentPct}%`, background: DEEPSEEK_BLUE }} />
        </div>
        <div className={styles.limitFoot}>
          <span>{spentPct}% do total do mês ({cur} {formatMoney(total)}) já foi gasto</span>
          <span className={styles.pushRight}>Hoje: {cur} {formatMoney(data.spentToday)}</span>
        </div>
      </div>
    </>
  );
}
