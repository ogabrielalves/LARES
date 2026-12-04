import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { errorMessage } from '@/services/agents';
import { logsClear, logsOpen, logsRead, type LogEntry } from '@/services/logs';
import { copyText } from '@/utils/clipboard';
import { useT } from '@/i18n';
import base from '../../SettingsPage.module.css';
import styles from './Logs.module.css';

type Filter = 'errors' | 'all';

const SHOWN = 400;

const isProblem = (e: LogEntry) => e.level === 'ERRO' || e.level === 'AVISO';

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

export function LogsTab() {
  const t = useT();
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState<Filter>('errors');
  const [query, setQuery] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const reload = useCallback(
    () =>
      logsRead()
        .then((list) => {
          setEntries(list);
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

  const problems = useMemo(() => entries.filter(isProblem).length, [entries]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter(
      (e) => (filter === 'all' || isProblem(e)) && (!q || e.message.toLowerCase().includes(q) || e.source.toLowerCase().includes(q)),
    );
  }, [entries, filter, query]);

  const copy = async () => {
    if (!(await copyText(asText(rows)))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const clear = async () => {
    setConfirmClear(false);
    try {
      await logsClear();
      await reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  return (
    <section className={base.section} aria-labelledby="sec-logs">
      <div>
        <h2 id="sec-logs" className={base.h2}>{t('logs.title')}</h2>
        <p className={base.sub}>{t('logs.sub')}</p>
      </div>

      <div className={styles.bar}>
        <SegmentedControl<Filter>
          label={t('logs.filter')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'errors', label: t('logs.filter.errors', { n: problems }) },
            { value: 'all', label: t('logs.filter.all') },
          ]}
        />
        <div className={styles.search}>
          <Icon name="search" size={15} />
          <input
            type="search"
            aria-label={t('logs.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('logs.search')}
            autoComplete="off"
            className={styles.searchInput}
          />
        </div>
      </div>

      <div className={styles.actions}>
        <Button size="sm" icon={<Icon name="replay" size={14} />} onClick={() => void reload()}>{t('logs.refresh')}</Button>
        <Button size="sm" icon={<Icon name={copied ? 'check' : 'copy'} size={14} />} onClick={() => void copy()} disabled={rows.length === 0}>
          {copied ? t('logs.copied') : t('logs.copy')}
        </Button>
        <Button size="sm" icon={<Icon name="folder" size={14} />} onClick={() => void logsOpen().catch((e) => setErr(errorMessage(e)))}>
          {t('logs.openFolder')}
        </Button>
        {confirmClear ? (
          <span className={styles.confirm}>
            {t('logs.clear.confirm')}
            <Button size="sm" variant="danger" onClick={() => void clear()}>{t('logs.clear.yes')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>{t('common.cancel')}</Button>
          </span>
        ) : (
          <Button size="sm" variant="ghost" icon={<Icon name="trash" size={14} />} onClick={() => setConfirmClear(true)} disabled={entries.length === 0}>
            {t('logs.clear')}
          </Button>
        )}
      </div>

      {err && <div role="alert" className={base.error}>{err}</div>}

      {rows.length === 0 ? (
        <div className={styles.empty}>{filter === 'errors' && !query ? t('logs.empty.errors') : t('logs.empty')}</div>
      ) : (
        <ol className={styles.list} aria-label={t('logs.title')}>
          {rows.slice(0, SHOWN).map((e, i) => (
            <li key={`${e.time}-${e.pid}-${i}`} className={styles.row} data-level={e.level}>
              <div className={styles.meta}>
                <span className={styles.level} data-level={e.level}>{e.level}</span>
                <span className={styles.source}>{e.source}</span>
                <span className={styles.time} title={`${e.time} · pid ${e.pid}`}>{localTime(e.time)}</span>
              </div>
              <div className={styles.msg}>{e.message}</div>
            </li>
          ))}
        </ol>
      )}
      {rows.length > SHOWN && <p className={styles.more}>{t('logs.more', { n: rows.length - SHOWN })}</p>}
    </section>
  );
}
