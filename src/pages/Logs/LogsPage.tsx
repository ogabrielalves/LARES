import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppRail } from '@/components/organisms/AppRail';
import { Icon } from '@/components/atoms/Icon';
import { errorMessage } from '@/services/agents';
import { logsClear, logsOpen, logsRead, logsSize, type LogEntry } from '@/services/logs';
import { copyText } from '@/utils/clipboard';
import styles from './LogsPage.module.css';

type Tab = 'err' | 'all';
type Lv = 'info' | 'warn' | 'error';

const SHOWN = 400;
const FOLD = 200;

const LEVELS: Record<Lv, { tag: string; name: string }> = {
  info: { tag: 'INFO', name: 'Info' },
  warn: { tag: 'AVISO', name: 'Avisos' },
  error: { tag: 'ERRO', name: 'Erros' },
};

const lvOf = (e: LogEntry): Lv => (e.level === 'ERRO' ? 'error' : e.level === 'AVISO' ? 'warn' : 'info');

const localTime = (time: string) => {
  const d = new Date(time.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return time;
  const hm = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? hm : `${d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' })} ${hm}`;
};

const asText = (list: LogEntry[]) =>
  list
    .slice()
    .reverse()
    .map((e) => `${e.time} [pid ${e.pid}] ${e.level} ${e.source}: ${e.message}`)
    .join('\n');

const fmtSize = (b: number) => {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB`;
  return `${(b / 1024 / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;
};

const keyOf = (e: LogEntry, i: number) => `${e.time}-${e.pid}-${i}`;

export function LogsPage() {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [lv, setLv] = useState<Record<Lv, boolean>>({ info: true, warn: true, error: true });
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const reload = useCallback(
    () =>
      Promise.all([logsRead(), logsSize().catch(() => null)])
        .then(([list, bytes]) => {
          setEntries(list);
          setSize(bytes);
          setErr('');
        })
        .catch((e) => setErr(errorMessage(e))),
    [],
  );

  useEffect(() => {
    void reload();
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, 3000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(timer.current);
    };
  }, [reload]);

  const visible = entries;
  const counts = useMemo(() => {
    const c: Record<Lv, number> = { info: 0, warn: 0, error: 0 };
    visible.forEach((e) => (c[lvOf(e)] += 1));
    return c;
  }, [visible]);

  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      visible.filter((e) => {
        const l = lvOf(e);
        if (tab === 'err' ? l !== 'error' : !lv[l]) return false;
        return !q || e.message.toLowerCase().includes(q) || e.source.toLowerCase().includes(q);
      }),
    [visible, tab, lv, q],
  );

  const refresh = async () => {
    if (busy) return;
    setBusy(true);
    await reload();
    window.setTimeout(() => setBusy(false), 400);
  };

  const copy = async () => {
    if (!(await copyText(asText(rows)))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const clear = async () => {
    setConfirm(false);
    try {
      await logsClear();
      setCleared(true);
      setOpen({});
      await reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const empty = rows.length === 0;

  const emptyTitle = cleared && visible.length <= 1 ? 'Nenhum log por aqui' : q ? 'Nada encontrado' : tab === 'err' ? 'Nenhum erro registrado' : 'Nenhum evento neste filtro';
  const emptySub =
    cleared && visible.length <= 1
      ? 'Os logs foram limpos. Novos eventos aparecem aqui.'
      : q
        ? `Nenhum log combina com "${query}".`
        : tab === 'err'
          ? 'Tudo certo por enquanto. Os avisos e eventos ficam na aba Tudo.'
          : 'Ative um nível acima para ver mais eventos.';

  return (
    <div className={styles.window}>
      <AppRail active="logs" />
      <main className={styles.main}>
        <div className={styles.wrap}>
          <header className={`${styles.rise} ${styles.head}`} data-tauri-drag-region>
            <div className={styles.titleRow}>
              <h1 className={styles.title}>Logs</h1>
              {size !== null && (
                <span className={styles.size} title="Espaço que os arquivos de log ocupam na pasta">
                  <Icon name="folder" size={13} />
                  {fmtSize(size)} em disco
                </span>
              )}
            </div>
            <p className={styles.sub}>
              Erros e eventos do LARES, dos agentes e dos servidores do Cofre e da tela. Se algo falhar, copie daqui e mande para quem cuida do app. Nenhum valor do Cofre aparece aqui.
            </p>
          </header>

          <div className={`${styles.rise} ${styles.d1} ${styles.bar}`}>
            <div role="tablist" aria-label="Filtro de logs" className={styles.tabs}>
              <span className={styles.thumb} aria-hidden="true" style={{ transform: `translateX(${tab === 'err' ? '0' : '100%'})` }} />
              <button type="button" role="tab" aria-selected={tab === 'err'} className={tab === 'err' ? styles.tabOn : ''} onClick={() => setTab('err')}>
                Erros
                <span className={`${styles.count} ${counts.error ? styles.countErr : ''}`}>{counts.error}</span>
              </button>
              <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? styles.tabOn : ''} onClick={() => setTab('all')}>
                Tudo
              </button>
            </div>
            <label className={styles.search}>
              <Icon name="search" size={16} />
              <span className={styles.sr}>Buscar nos logs</span>
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar nos logs" autoComplete="off" />
              {query && (
                <button type="button" className={styles.clearQ} aria-label="Limpar busca" onClick={() => setQuery('')}>
                  <Icon name="close" size={14} strokeWidth={2.4} />
                </button>
              )}
            </label>
          </div>

          <div className={`${styles.rise} ${styles.d2} ${styles.actions}`}>
            <button type="button" className={styles.btn} onClick={() => void refresh()}>
              <span className={busy ? styles.spin : undefined}><Icon name="replay" size={15} /></span>
              {busy ? 'Atualizando' : 'Atualizar'}
            </button>
            <button type="button" className={`${styles.btn} ${copied ? styles.btnOk : ''}`} onClick={() => void copy()} disabled={empty}>
              <Icon name={copied ? 'check' : 'copy'} size={15} />
              {copied ? 'Copiado' : 'Copiar'}
            </button>
            <button type="button" className={styles.btn} onClick={() => void logsOpen().catch((e) => setErr(errorMessage(e)))}>
              <Icon name="folder" size={15} />
              Abrir pasta
            </button>
            {confirm ? (
              <span className={styles.confirm}>
                Apagar os arquivos de log da pasta{size ? ` (${fmtSize(size)})` : ''}?
                <button type="button" className={`${styles.btn} ${styles.btnDangerFill}`} onClick={() => void clear()}>Apagar</button>
                <button type="button" className={styles.btn} onClick={() => setConfirm(false)}>Cancelar</button>
              </span>
            ) : (
              <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => setConfirm(true)} disabled={!entries.length && !size}>
                <Icon name="trash" size={15} />
                Limpar
              </button>
            )}
            {tab === 'all' && (
              <div role="group" aria-label="Níveis" className={styles.levels}>
                {(Object.keys(LEVELS) as Lv[]).map((k) => (
                  <button key={k} type="button" aria-pressed={lv[k]} data-lv={k} className={`${styles.lv} ${lv[k] ? styles.lvOn : ''}`} onClick={() => setLv((s) => ({ ...s, [k]: !s[k] }))}>
                    <i aria-hidden="true" />
                    {LEVELS[k].name}
                    <span>{counts[k]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {cleared && (
            <div className={styles.cleared} role="status">
              <strong>Logs apagados da pasta.</strong>
              <span>Novos eventos aparecem aqui assim que acontecerem.</span>
              <button type="button" onClick={() => setCleared(false)}>Ok</button>
            </div>
          )}

          {err && <div role="alert" className={styles.err}>{err}</div>}

          <div key={tab} className={tab === 'err' ? styles.slL : styles.slR}>
            {empty ? (
              <div className={styles.empty}>
                <span className={tab === 'err' && !q ? styles.emptyOk : styles.emptyIcon} aria-hidden="true">
                  <Icon name={tab === 'err' && !q ? 'check' : 'search'} size={22} strokeWidth={tab === 'err' && !q ? 2.4 : 2} />
                </span>
                <div className={styles.emptyT}>{emptyTitle}</div>
                <div className={styles.emptyD}>{emptySub}</div>
              </div>
            ) : (
              <ol className={styles.list} aria-label="Logs">
                {rows.slice(0, SHOWN).map((e, i) => {
                  const k = keyOf(e, i);
                  const long = e.message.length > FOLD;
                  const isOpen = !!open[k];
                  const l = lvOf(e);
                  return (
                    <li key={k} className={styles.row}>
                      <div className={styles.meta}>
                        <span className={styles.tag} data-lv={l}>{LEVELS[l].tag}</span>
                        <span className={styles.src}>{e.source}</span>
                        <span className={styles.time} title={`${e.time} · pid ${e.pid}`}>{localTime(e.time)}</span>
                      </div>
                      <div className={`${styles.msg} ${long && !isOpen ? styles.clamp : ''}`}>{e.message}</div>
                      {long && (
                        <button type="button" className={styles.fold} onClick={() => setOpen((s) => ({ ...s, [k]: !isOpen }))}>
                          <span style={{ transform: `rotate(${isOpen ? 180 : 0}deg)` }}><Icon name="chevronDown" size={12} strokeWidth={2.4} /></span>
                          {isOpen ? 'Mostrar menos' : 'Ver mensagem completa'}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {tab === 'all' && (
              <div className={styles.foot}>
                {rows.length} {rows.length === 1 ? 'evento' : 'eventos'}
                {q ? ' para a busca' : ''}
                {rows.length > SHOWN ? ` · mostrando os ${SHOWN} mais recentes (o resto está em Abrir pasta)` : ''}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
