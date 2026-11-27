import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { ThemeSwitch } from '@/components/molecules/ThemeSwitch';
import { WindowLayout } from '@/components/templates/WindowLayout';
import { errorMessage } from '@/services/agents';
import { currencySymbol, deepseekKeyReady, deepseekUsage, formatMoney, openDeepseekSite, type DeepseekUsage } from '@/services/deepseek';
import { useQuotaStore } from '@/stores/quotaStore';
import { useUiStore } from '@/stores/uiStore';
import type { QuotaWindow } from '@/types/agent';
import { quotaColor, toPct } from '@/utils/usage';
import styles from './UsagePage.module.css';

const DEEPSEEK_BLUE = '#4D6BFE';

/** "Renova às 14:30 · em 3h" ou "Renova segunda, 30/11 · em 3 dias". */
function renewLabel(resetsAtSec: number, now = Date.now()): string {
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

function Limit({ name, w }: { name: string; w: QuotaWindow | null }) {
  const pct = w ? toPct(w.utilization) : 0;
  return (
    <div className={styles.limit}>
      <div className={styles.limitHead}>
        <span className={styles.limitName}>{name}</span>
        <span className={styles.big}>{w ? `${pct}%` : '—'}</span>
      </div>
      <div role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={styles.bar}>
        <div className={styles.fill} style={{ width: `${pct}%`, background: quotaColor(pct) }} />
      </div>
      <div className={styles.limitFoot}>
        {w ? (
          <>
            <span>{100 - pct}% restante</span>
            <span className={styles.renew}>
              <Icon name="replay" size={14} />
              {renewLabel(w.resetsAt)}
            </span>
          </>
        ) : (
          <span>Aparece depois da primeira mensagem a um agente Claude.</span>
        )}
      </div>
    </div>
  );
}

function ClaudeCard() {
  const fiveHour = useQuotaStore((s) => s.fiveHour);
  const sevenDay = useQuotaStore((s) => s.sevenDay);
  return (
    <section aria-labelledby="uso-claude" className={styles.card}>
      <div className={styles.cardHead}>
        <span aria-hidden="true" className={styles.logo}><EngineIcon engine="claude" size={26} /></span>
        <div>
          <h2 id="uso-claude" className={styles.cardTitle}>Claude Code</h2>
          <div className={styles.cardSub}>Cota da assinatura, dividida entre os agentes Claude</div>
        </div>
      </div>
      <Limit name="Janela de 5 horas" w={fiveHour} />
      <Limit name="Uso semanal" w={sevenDay} />
    </section>
  );
}

type DsState = { kind: 'loading' } | { kind: 'nokey' } | { kind: 'err'; text: string } | { kind: 'ok'; data: DeepseekUsage };

function DeepseekCard() {
  const [state, setState] = useState<DsState>({ kind: 'loading' });
  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      if (!(await deepseekKeyReady())) return setState({ kind: 'nokey' });
      setState({ kind: 'ok', data: await deepseekUsage() });
    } catch (e) {
      setState({ kind: 'err', text: errorMessage(e) });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="uso-deepseek" className={styles.card}>
      <div className={styles.cardHead}>
        <span aria-hidden="true" className={styles.logo}><EngineIcon engine="deepseek" size={26} /></span>
        <div>
          <h2 id="uso-deepseek" className={styles.cardTitle}>DeepSeek</h2>
          <div className={styles.cardSub}>Saldo pré-pago, cobrado por uso</div>
        </div>
        <Button size="sm" style={{ marginLeft: 'auto' }} disabled={state.kind === 'loading'} onClick={() => void load()} icon={state.kind === 'loading' ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="replay" size={14} />}>
          Atualizar
        </Button>
      </div>
      <div className={styles.dsBody}>
        {state.kind === 'loading' && <p className={styles.muted}>Consultando a DeepSeek…</p>}
        {state.kind === 'nokey' && (
          <p className={styles.muted}>Cole a chave da DeepSeek em Configurações › Integrações para ver o saldo e o gasto.</p>
        )}
        {state.kind === 'err' && <p role="alert" className={styles.err}>{state.text}</p>}
        {state.kind === 'ok' && <DeepseekNumbers data={state.data} />}
        <div className={styles.dsFoot}>
          <span>Não renova: o saldo acaba e você recarrega quando quiser.</span>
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
  const maxModel = Math.max(...data.byModel.map((m) => m.value), 0);
  return (
    <>
      <div className={styles.stats}>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Gasto este mês</div>
          <div className={styles.statValue}>{cur} {formatMoney(spent)}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Saldo disponível</div>
          <div className={styles.statValue} style={data.balance.available ? undefined : { color: 'var(--danger)' }}>
            {cur} {formatMoney(balance)}
          </div>
        </div>
      </div>
      <div className={styles.spentBlock}>
        <div role="progressbar" aria-label="Parte do saldo do mês já gasta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={spentPct} className={styles.bar}>
          <div className={styles.fill} style={{ width: `${spentPct}%`, background: DEEPSEEK_BLUE }} />
        </div>
        <div className={styles.limitFoot}>
          <span>{spentPct}% do total do mês ({cur} {formatMoney(total)}) já foi gasto</span>
          <span className={styles.pushRight}>Hoje: {cur} {formatMoney(data.spentToday)}</span>
        </div>
      </div>
      <div>
        <div className={styles.kicker}>Gasto por modelo</div>
        <div className={styles.models}>
          {data.byModel.map((m) => (
            <div key={m.id} className={styles.model}>
              <span className={styles.modelName}>{m.name}</span>
              <div aria-hidden="true" className={styles.modelBar}>
                <div className={styles.fill} style={{ width: `${maxModel > 0 ? Math.round((m.value / maxModel) * 100) : 0}%`, background: DEEPSEEK_BLUE }} />
              </div>
              <span className={styles.modelValue}>{cur} {formatMoney(m.value)}</span>
            </div>
          ))}
        </div>
      </div>
      <p className={styles.note}>
        A DeepSeek só informa o saldo, então o Claudios mede o gasto pela queda do saldo depois de cada resposta
        {data.since ? `, desde ${data.since.split('-').reverse().join('/')}` : ' (ainda nada medido)'}. Gastos feitos fora do
        Claudios entram em “Outros”.
      </p>
    </>
  );
}

/** Uso: cota do Claude e saldo/gasto da DeepSeek. */
export function UsagePage() {
  const openAgents = useUiStore((s) => s.openAgents);
  const left = (
    <>
      <Button size="sm" onClick={() => openAgents()} icon={<Icon name="back" size={16} />} style={{ paddingLeft: 8 }}>
        Agentes
      </Button>
      <h1 className={styles.title} data-tauri-drag-region>Uso</h1>
      <span className={styles.subtitle} data-tauri-drag-region>Quanto cada IA já consumiu</span>
    </>
  );
  return (
    <WindowLayout headerLeft={left} headerRight={<ThemeSwitch />}>
      <main className={styles.grid}>
        <ClaudeCard />
        <DeepseekCard />
      </main>
    </WindowLayout>
  );
}
