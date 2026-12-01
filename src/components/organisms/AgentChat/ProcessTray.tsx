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
function TaskLog({ sessionId, task }: { sessionId: string; task: BgTask }) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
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

  // Segue o fim da saída, a não ser que você tenha rolado para cima.
  const stick = useRef(true);
  useEffect(() => {
    const el = boxRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [text]);

  const lines = (text ?? '').replace(/\n+$/, '').split('\n');
  return (
    <div
      ref={boxRef}
      className={`${styles.log} selectable`}
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
      aria-live="off"
    >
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
    </div>
  );
}

type Props = {
  agent: Agent;
  open: boolean;
  onToggle: () => void;
};

export function ProcessTray({ agent, open, onToggle }: Props) {
  const markTaskStopping = useAgentsStore((s) => s.markTaskStopping);
  const dismissTask = useAgentsStore((s) => s.dismissTask);
  const addNotice = useAgentsStore((s) => s.addNotice);
  const [logOpen, setLogOpen] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());
  const tasks = agent.tasks;
  const running = tasks.filter((t) => t.status === 'running').length;

  // O relógio só anda enquanto algo roda.
  useEffect(() => {
    if (running === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  if (tasks.length === 0) return null;

  const stop = (t: BgTask) => {
    markTaskStopping(agent.id, t.id, true);
    stopTask(agent.id, t.id).catch((e) => {
      markTaskStopping(agent.id, t.id, false);
      addNotice(agent.id, `Não consegui parar "${t.title}": ${errorMessage(e)}`);
    });
  };

  const meta = (t: BgTask, short: boolean) => {
    const time = uptime((t.endedAt ?? now) - t.startedAt);
    if (t.status !== 'running') return short ? statusLabel(t).toLowerCase() : `encerrado · ${time}`;
    const port = t.kind === 'shell' ? portOf(t.cmd) : null;
    return port ? `porta ${port} · ${time}` : time;
  };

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
              data-on={on || undefined}
              aria-expanded={open}
              aria-label={`${k.label}: ${t.title}, ${statusLabel(t).toLowerCase()}. ${open ? 'Recolher' : 'Abrir'} lista de processos`}
              title={t.cmd ? `$ ${t.cmd}` : t.title}
              onClick={onToggle}
            >
              <span className={`${styles.dot} ${on ? styles.live : ''}`} data-tone={on ? 'on' : t.status} aria-hidden="true" />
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
                    <span className={styles.tile} data-on={on || undefined} aria-hidden="true">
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
                        {showLog ? 'Recolher saída' : 'Ver saída'}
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
                  {showLog && canLog && agent.sessionId && <TaskLog sessionId={agent.sessionId} task={t} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
