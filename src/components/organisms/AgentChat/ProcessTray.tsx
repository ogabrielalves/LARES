import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { errorMessage, stopTask, taskOutput } from '@/services/agents';
import { useAgentsStore } from '@/stores/agentsStore';
import type { Agent, BgTask } from '@/types/agent';
import styles from './ProcessTray.module.css';

/** Coisas que o agente deixou rodando (uma API, um `tail -f`…), em cima do campo de mensagem. */

const KIND: Record<BgTask['kind'], { label: string; icon: IconName }> = {
  shell: { label: 'Shell', icon: 'terminal' },
  monitor: { label: 'Monitor', icon: 'eye' },
  agent: { label: 'Agente', icon: 'sparkles' },
};

/** Quanto tempo está rodando: 04:12 ou 1:04:12. */
export function uptime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function statusLabel(t: BgTask): string {
  if (t.status === 'running') return t.stopping ? 'Parando…' : t.kind === 'monitor' ? 'Vigiando' : 'Rodando';
  if (t.status === 'failed') return 'Falhou';
  if (t.status === 'stopped') return 'Parado';
  return 'Concluído';
}

/** Porta em que um servidor ficou ouvindo, achada no comando (`--port 3000`, `PORT=8080`, `:5173`). */
function portOf(cmd: string): string | null {
  const m = /(?:--port[= ]|-p |PORT=|localhost:|127\.0\.0\.1:|0\.0\.0\.0:)(\d{2,5})\b/i.exec(cmd);
  return m ? m[1] : null;
}

/** Cor de cada linha da saída: erro, aviso, sucesso ou normal. */
function lineTone(line: string): string | undefined {
  if (/\b(error|erro|exception|fatal|failed|falhou|panic)\b|\s5\d\d\s/i.test(line)) return 'err';
  if (/\b(warn|warning|aviso)\b/i.test(line)) return 'warn';
  if (/\b(listening|ouvindo|ready|pronto|started|iniciado|compiled|conectado|connected)\b/i.test(line)) return 'ok';
  return undefined;
}

/** Saída da tarefa, lida de novo a cada pouco enquanto ela roda. */
function useTaskOutput(sessionId: string, task: BgTask) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const running = task.status === 'running';
  useEffect(() => {
    let alive = true;
    const read = () =>
      taskOutput(sessionId, task.id)
        .then((t) => alive && (setText(t), setErr(null)))
        .catch((e) => alive && setErr(errorMessage(e)));
    void read();
    if (!running) return () => void (alive = false);
    const timer = window.setInterval(read, 1500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [sessionId, task.id, running]);
  return { text, err, running };
}

/** Rolagem que segue o fim da saída, a não ser que você tenha rolado para cima. */
function useStick(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [dep]);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  return { ref, onScroll };
}

/** Shell: a saída numa janelinha de terminal (design "Chat V2"). */
function ShellView({ sessionId, task, tail, inline = false }: { sessionId: string; task: BgTask; tail?: number; inline?: boolean }) {
  const { text, err, running } = useTaskOutput(sessionId, task);
  const { ref, onScroll } = useStick(text);
  const all = (text ?? '').replace(/\n+$/, '').split('\n');
  const lines = tail ? all.slice(-tail) : all;
  return (
    <div className={`${styles.term} ${inline ? styles.termInline : ''}`}>
      <div className={styles.termBar}>
        <span className={styles.termDots} data-off={!running || undefined} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className={styles.termTitle}>{task.title} — shell</span>
        <span className={styles.termState} data-off={!running || undefined}>
          <span className={`${styles.termPulse} ${running ? styles.live : ''}`} aria-hidden="true" />
          {statusLabel(task)}
        </span>
      </div>
      <div ref={ref} className={`${styles.termBody} selectable`} onScroll={onScroll} aria-live="off">
        {task.cmd && (
          <div className={styles.termCmd}>
            $ <span>{task.cmd}</span>
          </div>
        )}
        {err ? (
          <div data-tone="err">{err}</div>
        ) : text === null ? (
          <div className={styles.logMuted}>Lendo a saída…</div>
        ) : text.trim() === '' ? (
          <div className={styles.logMuted}>Nada na saída ainda.</div>
        ) : (
          lines.map((l, i) => (
            <div key={i} data-tone={lineTone(l)}>
              {l || ' '}
            </div>
          ))
        )}
        {running && <span className={styles.cursor} aria-hidden="true" />}
      </div>
    </div>
  );
}

const SEV = { err: 'ERRO', warn: 'AVISO', info: 'INFO' } as const;
const stamp = (l: string) => /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*/.exec(l);
const BARS = 14;

/** Monitor: contadores, atividade recente e a lista de eventos, lidos da saída (design "Chat V2"). */
function MonitorView({ sessionId, task, tail, inline = false }: { sessionId: string; task: BgTask; tail?: number; inline?: boolean }) {
  const { text, err, running } = useTaskOutput(sessionId, task);
  const { ref, onScroll } = useStick(text);
  const lines = (text ?? '').split('\n').filter((l) => l.trim() !== '');
  const evs = lines.map((l) => {
    const tone = (lineTone(l) === 'err' ? 'err' : lineTone(l) === 'warn' ? 'warn' : 'info') as keyof typeof SEV;
    const m = stamp(l);
    return { tone, time: m?.[1] ?? '', msg: m ? l.slice(m[0].length) : l };
  });
  const shown = tail ? evs.slice(-tail) : evs;
  const errN = evs.filter((e) => e.tone === 'err').length;
  const warnN = evs.filter((e) => e.tone === 'warn').length;
  // Atividade: a saída dividida em faixas; a altura é quantas linhas caíram em cada uma.
  const size = Math.max(1, Math.ceil(evs.length / BARS));
  const buckets = Array.from({ length: BARS }, (_, i) => evs.slice(i * size, (i + 1) * size).length);
  const max = Math.max(1, ...buckets);
  return (
    <div className={`${styles.mon} ${inline ? styles.monInline : ''}`}>
      <div className={styles.monStats}>
        <div className={styles.stat}>
          <b>{evs.length}</b>
          <span>eventos</span>
        </div>
        <div className={`${styles.stat} ${styles.statErr}`}>
          <b>{errN}</b>
          <span>erros</span>
        </div>
        <div className={`${styles.stat} ${styles.statWarn}`}>
          <b>{warnN}</b>
          <span>avisos</span>
        </div>
        <div className={`${styles.stat} ${styles.statBars}`}>
          <div className={styles.bars} aria-hidden="true">
            {buckets.map((n, i) => (
              <span key={i} data-on={running || undefined} style={{ height: `${n ? 22 + (78 * n) / max : 8}%` }} />
            ))}
          </div>
          <span>Atividade recente</span>
        </div>
      </div>
      <div className={styles.monLabel}>{evs.length > 0 ? (tail && evs.length > tail ? 'Últimos eventos' : 'Eventos') : ''}</div>
      <div ref={ref} className={`${styles.monList} selectable`} onScroll={onScroll} aria-live="off">
        {err ? (
          <div className={styles.monEmpty} data-tone="err">{err}</div>
        ) : text === null ? (
          <div className={styles.monEmpty}>Lendo a saída…</div>
        ) : evs.length === 0 ? (
          <div className={styles.monEmpty}>Nenhum evento ainda.</div>
        ) : (
          shown.map((e, i) => (
            <div key={i} className={styles.ev}>
              <span className={styles.evTime}>{e.time}</span>
              <span className={styles.evSev} data-tone={e.tone}>{SEV[e.tone]}</span>
              <span className={styles.evMsg} title={e.msg}>{e.msg}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

type Props = {
  agent: Agent;
  open: boolean;
  onToggle: () => void;
};

function useStopTask(agent: Agent) {
  const markTaskStopping = useAgentsStore((s) => s.markTaskStopping);
  const addNotice = useAgentsStore((s) => s.addNotice);
  return (t: BgTask) => {
    markTaskStopping(agent.id, t.id, true);
    stopTask(agent.id, t.id).catch((e) => {
      markTaskStopping(agent.id, t.id, false);
      addNotice(agent.id, `Não consegui parar "${t.title}": ${errorMessage(e)}`);
    });
  };
}

function useClock(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function taskMeta(t: BgTask, now: number, short: boolean) {
  const time = uptime((t.endedAt ?? now) - t.startedAt);
  if (t.status !== 'running') return short ? statusLabel(t).toLowerCase() : `encerrado · ${time}`;
  const port = t.kind === 'shell' ? portOf(t.cmd) : null;
  return port ? `porta ${port} · ${time}` : time;
}

const TAIL = 3;

export function ProcessCard({ agent, taskId }: { agent: Agent; taskId: string }) {
  const task = agent.tasks.find((t) => t.id === taskId);
  const stop = useStopTask(agent);
  const now = useClock(task?.status === 'running');
  const [full, setFull] = useState(false);
  if (!task || task.kind === 'agent' || !agent.sessionId) return null;
  const on = task.status === 'running';
  const monitor = task.kind === 'monitor';
  const toggleLabel = full ? (monitor ? 'Recolher eventos' : 'Recolher saída') : monitor ? 'Ver todos os eventos' : 'Ver saída completa';
  const stopBtn = on && (
    <button type="button" className={`${styles.btn} ${monitor ? styles.danger : styles.termStop}`} disabled={task.stopping || !agent.alive} onClick={() => stop(task)}>
      <Icon name="stop" size={11} fill="currentColor" stroke="none" />
      {task.stopping ? 'Parando…' : monitor ? 'Parar de vigiar' : 'Parar'}
    </button>
  );
  if (!monitor)
    return (
      <div className={styles.shellCard}>
        <ShellView sessionId={agent.sessionId} task={task} tail={full ? undefined : TAIL} inline />
        <div className={styles.shellFoot}>
          <span className={styles.footMeta}>{taskMeta(task, now, false)}</span>
          <span className={styles.spacer} />
          <button type="button" className={`${styles.btn} ${styles.termBtn}`} aria-expanded={full} onClick={() => setFull((v) => !v)}>
            {toggleLabel}
          </button>
          {stopBtn}
        </div>
      </div>
    );
  return (
    <div className={styles.monCard}>
      <div className={styles.monHead}>
        <span className={styles.monIcon} data-on={on || undefined} aria-hidden="true">
          {on && <span className={styles.ringPulse} />}
          <Icon name="eye" size={24} />
        </span>
        <div className={styles.info}>
          <div className={styles.monTitle}>{task.title}</div>
          <div className={styles.monSub}>
            {task.cmd && (
              <>
                Vigiando <span className={styles.mono}>{task.cmd}</span> ·{' '}
              </>
            )}
            {taskMeta(task, now, false)}
          </div>
        </div>
        <span className={styles.monPill} data-tone={on ? 'on' : task.status}>
          {statusLabel(task)}
        </span>
      </div>
      <MonitorView sessionId={agent.sessionId} task={task} tail={full ? undefined : TAIL} inline />
      <div className={styles.monFoot}>
        <button type="button" className={`${styles.btn} ${styles.monBtn}`} aria-expanded={full} onClick={() => setFull((v) => !v)}>
          {toggleLabel}
        </button>
        <span className={styles.footHint}>{on ? 'Segue rodando enquanto vocês conversam.' : 'Processo encerrado.'}</span>
        {stopBtn}
      </div>
    </div>
  );
}

export function ProcessTray({ agent, open, onToggle }: Props) {
  const dismissTask = useAgentsStore((s) => s.dismissTask);
  const [logOpen, setLogOpen] = useState<Record<string, boolean>>({});
  const tasks = agent.tasks;
  const running = tasks.filter((t) => t.status === 'running').length;
  const now = useClock(running > 0);
  const stop = useStopTask(agent);

  if (tasks.length === 0) return null;

  const meta = (t: BgTask, short: boolean) => taskMeta(t, now, short);

  return (
    <div className={styles.tray}>
      <div className={styles.chips}>
        {tasks.map((t) => {
          const k = KIND[t.kind];
          const on = t.status === 'running';
          return (
            <button
              key={t.id}
              type="button"
              className={styles.chip}
              data-kind={t.kind}
              data-on={on || undefined}
              aria-expanded={open}
              aria-label={`${k.label}: ${t.title}, ${statusLabel(t).toLowerCase()}. ${open ? 'Recolher' : 'Abrir'} lista de processos`}
              title={t.cmd ? `$ ${t.cmd}` : t.title}
              onClick={onToggle}
            >
              <span className={`${styles.dot} ${on ? styles.live : ''}`} data-tone={on ? 'on' : t.status} data-kind={t.kind} aria-hidden="true" />
              <Icon name={k.icon} size={15} />
              <span className={styles.chipKind}>{k.label}</span>
              <span className={styles.chipMeta}>{meta(t, true)}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-label={open ? 'Recolher processos' : 'Expandir processos'}
          title={open ? 'Recolher processos' : 'Expandir processos'}
          onClick={onToggle}
        >
          <Icon name="chevron" size={15} strokeWidth={2.2} style={{ transform: `rotate(${open ? 90 : -90}deg)`, transition: 'transform .2s' }} />
        </button>
      </div>

      {open && (
        <div className={styles.panel}>
          <ul className={styles.list}>
            {tasks.map((t) => {
              const k = KIND[t.kind];
              const on = t.status === 'running';
              const showLog = !!logOpen[t.id];
              const canLog = !!agent.sessionId && t.kind !== 'agent';
              return (
                <li key={t.id} className={styles.item}>
                  <div className={styles.row}>
                    <span className={styles.tile} data-kind={t.kind} data-on={on || undefined} aria-hidden="true">
                      <Icon name={k.icon} size={17} />
                    </span>
                    <div className={styles.info}>
                      <div className={styles.title}>
                        {t.title}{' '}
                        <span className={styles.state} data-tone={on ? 'on' : t.status}>
                          · {statusLabel(t)}
                        </span>
                      </div>
                      <div className={styles.cmd} title={t.cmd}>
                        {t.cmd ? `$ ${t.cmd} · ` : `${k.label} · `}
                        {meta(t, false)}
                      </div>
                    </div>
                    {canLog && (
                      <button
                        type="button"
                        className={styles.btn}
                        aria-expanded={showLog}
                        onClick={() => setLogOpen((s) => ({ ...s, [t.id]: !s[t.id] }))}
                      >
                        {showLog ? (t.kind === 'monitor' ? 'Recolher eventos' : 'Recolher saída') : t.kind === 'monitor' ? 'Ver eventos' : 'Ver saída'}
                      </button>
                    )}
                    {on ? (
                      <button type="button" className={`${styles.btn} ${styles.danger}`} disabled={t.stopping || !agent.alive} onClick={() => stop(t)}>
                        <Icon name="stop" size={11} fill="currentColor" stroke="none" />
                        Parar
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={`Tirar "${t.title}" da lista`}
                        title="Tirar da lista"
                        onClick={() => dismissTask(agent.id, t.id)}
                      >
                        <Icon name="close" size={14} />
                      </button>
                    )}
                  </div>
                  {showLog && canLog && agent.sessionId && (t.kind === 'monitor' ? <MonitorView sessionId={agent.sessionId} task={t} /> : <ShellView sessionId={agent.sessionId} task={t} />)}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
