import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/atoms/Icon';
import { engineName } from '@/components/atoms/EngineIcon';
import { Switch } from '@/components/atoms/Switch';
import { AppRail } from '@/components/organisms/AppRail';
import { Bot } from '@/components/organisms/Bot';
import { useAgentActions } from '@/hooks/useAgentActions';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { DeleteScheduleDialog } from './DeleteScheduleDialog';
import { useShallow } from 'zustand/react/shallow';
import { useAgentsStore } from '@/stores/agentsStore';
import { useRoutinesStore, type Routine, type RoutineDay } from '@/stores/routinesStore';
import { isDone, nextDue, useScheduleStore, type Schedule } from '@/stores/scheduleStore';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import { ALL_DAYS, WEEK, WEEKDAYS, WEEKEND, nextRunText, routineMessage, sameDays, scheduleText, whenText } from '@/utils/routines';
import cs from '../ClaudeSettings/ClaudeSettingsPage.module.css';
import styles from './SchedulesPage.module.css';

const p2 = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => `${p2(new Date(ms).getHours())}:${p2(new Date(ms).getMinutes())}`;
const parts = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
};
const fmtCd = (ms: number) => { const { h, m, s } = parts(ms); return h ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`; };
const fmtShort = (ms: number) => { const { h, m, s } = parts(ms); return h ? `${h}h${p2(m)}` : `${p2(m)}:${p2(s)}`; };
const repeatText = (s: Schedule) => (s.kind === 'every' ? `A cada ${s.min >= 60 && s.min % 60 === 0 ? `${s.min / 60} h` : `${s.min} min`}` : 'Uma vez');

function view(s: Schedule, now: number) {
  const done = isDone(s);
  const nx = nextDue(s, now);
  const cycle = s.kind === 'every' ? s.min * 60_000 : Math.max(1, s.due - s.made);
  const prog = done ? 1 : Math.min(1, Math.max(0, 1 - (nx - now) / cycle));
  const label = done ? 'Executada' : s.paused ? 'Em pausa' : s.kind === 'every' ? 'Repetindo' : 'Aguardando';
  return { s, done, nx, prog, label };
}
type V = ReturnType<typeof view>;

function Ring({ size, r, w, v, children }: { size: number; r: number; w: number; v: V; children: React.ReactNode }) {
  const c = 2 * Math.PI * r;
  return (
    <span className={cs.agRing} style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={w} />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={v.done ? 'var(--switch-off)' : 'var(--switch-on)'} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${(v.prog * c).toFixed(1)} ${c.toFixed(1)}`} />
      </svg>
      {children}
    </span>
  );
}

function AgentChip({ agent }: { agent: Agent }) {
  return (
    <span className={styles.agentTag}>
      <Bot color={agent.config.color} accessory={agent.config.accessory} size={18} label="" round />
      {agent.config.name}
    </span>
  );
}

type Tab = 'ag' | 'rot';
type Sel = { tab: Tab; id: string } | null;

/** Agendamentos: tudo que os agentes têm marcado (pedidos no chat) e as rotinas, num lugar só. */
export function SchedulesPage() {
  // Só redesenha quando muda a lista ou a configuração (nome, cor...) de um agente; não a cada
  // pedacinho de texto que um agente escreve. O resto do agente é lido na hora (a tela já se refaz a cada segundo).
  useAgentsStore(useShallow((s) => s.order.map((id) => s.agents[id]?.config)));
  const order = useAgentsStore((s) => s.order);
  const agents = useAgentsStore.getState().agents;
  const items = useScheduleStore((s) => s.items);
  const routines = useRoutinesStore((s) => s.routines);
  const removeRoutine = useRoutinesStore((s) => s.remove);
  const [tab, setTab] = useState<Tab>('ag');
  const [flt, setFlt] = useState<string>('todos');
  const [sel, setSel] = useState<Sel>(null);
  const [form, setForm] = useState<{ routine: Routine | null } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const list = useMemo(() => order.map((id) => agents[id]).filter((a): a is Agent => !!a), [order, agents]);
  const ok = (agentId: string) => !!agents[agentId] && (flt === 'todos' || flt === agentId);
  const all = items.filter((s) => agents[s.agentId]).map((s) => view(s, now));
  const nPend = all.filter((v) => !v.done).length;
  const pending = all.filter((v) => !v.done && ok(v.s.agentId)).sort((a, b) => a.nx - b.nx);
  const finished = all.filter((v) => v.done && ok(v.s.agentId)).sort((a, b) => b.s.due - a.s.due);
  const rots = routines.filter((r) => agents[r.agentId]);
  const nRotOn = rots.filter((r) => r.on).length;
  const rotShown = rots.filter((r) => ok(r.agentId));

  const pick = (t: Tab, id: string) => setSel({ tab: t, id });
  const goTab = (k: Tab) => setTab(k);
  const curAg = sel?.tab === 'ag' && tab === 'ag' ? all.find((v) => v.s.id === sel.id) ?? null : null;
  const curRot = sel?.tab === 'rot' && tab === 'rot' ? rots.find((r) => r.id === sel.id) ?? null : null;

  const askKeyed = `${tab}:${sel?.id ?? ''}`;
  return (
    <div className={styles.window}>
      <AppRail active="schedules" />
      <div className={styles.col}>
        <header className={styles.head} data-tauri-drag-region>
          <div className={styles.headText}>
            <h1 className={styles.title}>Agendamentos</h1>
            <p className={styles.sub}>Tudo que os seus agentes têm marcado, em um só lugar. Os agendamentos nascem no chat; as rotinas são as tarefas fixas.</p>
          </div>
          <div className={styles.stats}>
            <div className={styles.stat}><div className={styles.statN}>{nPend}</div><div className={styles.statL}>agendadas</div></div>
            <div className={styles.stat}><div className={styles.statN}>{nRotOn}</div><div className={styles.statL}>rotinas ativas</div></div>
            {tab === 'rot' && list.length > 0 && (
              <button type="button" className={styles.newBtn} onClick={() => setForm({ routine: null })}>
                <Icon name="plus" size={16} strokeWidth={2.4} />Nova rotina
              </button>
            )}
          </div>
        </header>

        <div className={styles.bar}>
          <div role="tablist" aria-label="Tipo" className={styles.tabs}>
            <span className={styles.thumb} aria-hidden="true" style={{ transform: `translateX(${tab === 'ag' ? '0' : '100%'})` }} />
            {([['ag', 'Agendamentos', nPend], ['rot', 'Rotinas', rots.length]] as const).map(([k, label, n]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} style={{ color: tab === k ? 'var(--text)' : 'var(--muted)' }} onClick={() => goTab(k)}>
                {label} <span>{n}</span>
              </button>
            ))}
          </div>
          <div role="group" aria-label="Agente" className={styles.chips}>
            <button type="button" aria-pressed={flt === 'todos'} className={`${styles.chip} ${flt === 'todos' ? styles.chipOn : ''}`} style={{ paddingLeft: 14 }} onClick={() => setFlt('todos')}>Todos</button>
            {list.map((a) => (
              <button key={a.id} type="button" aria-pressed={flt === a.id} className={`${styles.chip} ${flt === a.id ? styles.chipOn : ''}`} onClick={() => setFlt(a.id)}>
                <Bot color={a.config.color} accessory={a.config.accessory} size={22} label="" round />
                {a.config.name}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.body}>
          <div className={styles.list}>
            {tab === 'ag' && (
              <div key="ag" className={`${styles.slL} ${styles.stack}`}>
                {pending.length > 0 && (
                  <ul className={cs.agList}>
                    {pending.map((v) => {
                      const a = agents[v.s.agentId];
                      const on = curAg?.s.id === v.s.id;
                      return (
                        <li key={v.s.id}>
                          <button type="button" className={`${cs.agRow} ${on ? styles.rowSel : ''}`} aria-pressed={on} aria-label={`Abrir ${v.s.name}`} onClick={() => pick('ag', v.s.id)}>
                            <Ring size={60} r={26} w={4} v={v}><span className={cs.agCd}>{fmtShort(v.nx - now)}</span></Ring>
                            <span className={cs.agInfo}>
                              <span className={cs.agName}>{v.s.name}</span>
                              <span className={cs.agShort}>{v.s.short}</span>
                              <span className={cs.agChips}>
                                <AgentChip agent={a} />
                                <span className={cs.agChip}>{repeatText(v.s)}</span>
                                <span className={cs.agChip}>{v.label}</span>
                              </span>
                            </span>
                            <Icon name="chevron" size={16} style={{ color: 'var(--muted)', flex: 'none' }} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {pending.length === 0 && finished.length === 0 && (
                  <div className={styles.empty}><div className={styles.emptyT}>Nada agendado</div><div className={styles.emptyD}>Quando você pedir no chat, o agendamento aparece aqui.</div></div>
                )}
                {finished.length > 0 && (
                  <>
                    <div className={styles.sect}>Concluídas</div>
                    <ul className={`${cs.rotRuns} ${cs.agDone}`}>
                      {finished.map((v) => (
                        <li key={v.s.id}>
                          <button type="button" aria-label={`Abrir ${v.s.name}`} onClick={() => pick('ag', v.s.id)} style={curAg?.s.id === v.s.id ? { background: 'var(--sel-row)' } : undefined}>
                            <Icon name="check" size={15} strokeWidth={2.6} style={{ color: 'var(--ok)', flex: 'none' }} />
                            <span className={styles.doneName}>{v.s.name}</span>
                            <span style={{ color: 'var(--muted)' }}>{agents[v.s.agentId].config.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {tab === 'rot' && (
              <div key="rot" className={`${styles.slR} ${styles.stack}`}>
                {rotShown.length > 0 && (
                  <ul className={cs.agList}>
                    {rotShown.map((r) => <RotRow key={r.id} routine={r} agent={agents[r.agentId]} on={curRot?.id === r.id} onOpen={() => pick('rot', r.id)} />)}
                  </ul>
                )}
                {rotShown.length === 0 && (
                  <div className={styles.empty}>
                    <div className={styles.emptyT}>Nenhuma rotina</div>
                    <div className={styles.emptyD}>As rotinas de cada agente aparecem aqui.</div>
                    {list.length > 0 && <button type="button" className={styles.createBtn} onClick={() => setForm({ routine: null })}>Criar rotina</button>}
                  </div>
                )}
              </div>
            )}
          </div>

          <aside aria-label="Detalhes" className={styles.aside}>
            {curAg && <AgDetail key={askKeyed} v={curAg} agent={agents[curAg.s.agentId]} now={now} onGone={() => setSel(null)} />}
            {curRot && (
              <RotDetail
                key={askKeyed}
                routine={curRot}
                agent={agents[curRot.agentId]}
                onEdit={() => setForm({ routine: curRot })}
                onDelete={() => { removeRoutine(curRot.id); setSel(null); }}
              />
            )}
            {!curAg && !curRot && <div className={styles.none}>Escolha um item para ver os detalhes.</div>}
          </aside>
        </div>
      </div>
      {form && (
        <RoutineModal
          agents={list}
          routine={form.routine}
          defaultAgent={flt !== 'todos' ? flt : list[0]?.id}
          onClose={() => setForm(null)}
          onSaved={(id) => { setForm(null); if (id) { setTab('rot'); setFlt('todos'); setSel({ tab: 'rot', id }); } }}
          onDeleted={() => { setForm(null); setSel(null); }}
        />
      )}
    </div>
  );
}

function RotRow({ routine: r, agent, on, onOpen }: { routine: Routine; agent: Agent; on: boolean; onOpen: () => void }) {
  const patch = useRoutinesStore((s) => s.patch);
  const last = r.runs[0];
  const sub = `${r.on ? '' : 'Pausada · '}${scheduleText(r)}${last ? ` · última: ${whenText(last.at).toLowerCase()}` : ''}`;
  return (
    <li className={`${styles.rotRow} ${on ? styles.rowSel : ''}`}>
      <button type="button" className={styles.rotOpen} aria-pressed={on} aria-label={`Abrir ${r.name || 'nova rotina'}`} onClick={onOpen}>
        <span className={`${styles.rotIcon} ${r.on ? '' : cs.rotIconOff}`} aria-hidden="true"><Icon name="clock" size={21} /></span>
        <span className={cs.agInfo}>
          <span className={cs.agName}>{r.name || 'Nova rotina'}</span>
          <span className={cs.agShort}>{sub}</span>
          <AgentChip agent={agent} />
        </span>
      </button>
      <Switch label={`Ativar ${r.name || 'rotina'}`} checked={r.on} onChange={(v) => patch(r.id, { on: v })} />
    </li>
  );
}

function AgentCard({ agent }: { agent: Agent }) {
  const open = useUiStore((s) => s.openConversation);
  return (
    <button type="button" className={styles.agentCard} onClick={() => open(agent.id)}>
      <Bot color={agent.config.color} accessory={agent.config.accessory} size={38} label="" round />
      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{agent.config.name}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{[agent.config.title, engineName(agent.config.engine ?? 'claude')].filter(Boolean).join(' · ')}</span>
      </span>
      <span style={{ fontSize: 13, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>Abrir conversa<Icon name="chevron" size={14} /></span>
    </button>
  );
}

function AgDetail({ v, agent, now, onGone }: { v: V; agent: Agent; now: number; onGone: () => void }) {
  const patch = useScheduleStore((s) => s.patch);
  const remove = useScheduleStore((s) => s.remove);
  const [asking, setAsking] = useState(false);
  const { s } = v;
  const hist = s.runs.slice().sort((a, b) => b.at - a.at);
  const sub = v.done ? `Executada às ${clock(s.due)}` : s.paused ? 'Em pausa. Retoma de onde parou.' : s.kind === 'every' ? `Próxima às ${clock(v.nx)}` : `Executa às ${clock(v.nx)}`;
  const runNow = () => patch(s.id, { paused: false, done: false, due: Date.now() - 1 }); // o agendador dispara em seguida
  const togglePause = () => (s.paused ? patch(s.id, { paused: false, due: Date.now() + s.left }) : patch(s.id, { paused: true, left: Math.max(0, v.nx - Date.now()) }));
  const drop = () => { remove(s.id); onGone(); };
  return (
    <div className={styles.detail}>
      <div className={cs.agHero}>
        <Ring size={112} r={46} w={6} v={v}><span className={cs.agCdBig} style={{ color: v.done ? 'var(--muted)' : undefined }}>{v.done ? 'Feito' : fmtCd(v.nx - now)}</span></Ring>
        <h2 className={cs.agTitle}>{s.name}</h2>
        <span className={cs.agState} style={v.done ? { background: 'var(--ok-bg)', color: 'var(--ok)' } : undefined}>{v.label}</span>
        <span className={cs.agSub}>{sub}</span>
      </div>
      <AgentCard agent={agent} />
      {s.quote && (
        <div className={cs.agBlock}>
          <div className={cs.agLabel}>Pedido no chat</div>
          <div className={cs.agQuote}><span style={{ fontStyle: 'italic' }}>“{s.quote}”</span><span className={cs.agMeta}>Você pediu às {clock(s.made)}</span></div>
        </div>
      )}
      <div className={cs.agBlock}><div className={cs.agLabel}>O que {agent.config.name} vai fazer</div><div className={cs.agAct}>{s.act}</div></div>
      <div className={cs.agBlock}>
        <div className={cs.agLabel}>Detalhes</div>
        <dl className={cs.agDl}>
          <dt>Repetição</dt><dd>{repeatText(s)}</dd>
          <dt>Próxima execução</dt><dd>{v.done ? '—' : s.paused ? 'Em pausa' : clock(v.nx)}</dd>
          <dt>Criado às</dt><dd>{clock(s.made)}</dd>
          <dt>Execuções até agora</dt><dd>{s.runs.length}</dd>
        </dl>
      </div>
      <div className={cs.agBlock}>
        <div className={cs.agLabel}>Histórico</div>
        {hist.length === 0 ? (
          <div className={cs.agNone}>Ainda não executou.</div>
        ) : (
          <ul className={cs.rotRuns}>
            {hist.map((h) => (
              <li key={h.at}>
                <Icon name="check" size={15} strokeWidth={2.6} style={{ color: 'var(--ok)', flex: 'none' }} />
                <span className={cs.rotRunWhen} style={{ fontWeight: 400 }}>{h.res}</span>
                <span className={cs.rotRunMute}>{clock(h.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!v.done && (
        <div className={cs.agBtns}>
          <button type="button" className={cs.agBtn} onClick={runNow} disabled={!agent.alive} title={agent.alive ? '' : 'O agente não está rodando'}><Icon name="sparkles" size={15} strokeWidth={2.2} />Executar agora</button>
          <button type="button" className={cs.agBtn} onClick={togglePause}><Icon name={s.paused ? 'play' : 'pause'} size={15} strokeWidth={2.2} />{s.paused ? 'Retomar' : 'Pausar'}</button>
        </div>
      )}
      <button type="button" className={cs.agCancel} onClick={() => (v.done ? drop() : setAsking(true))}>{v.done ? 'Remover do registro' : 'Cancelar agendamento'}</button>
      {asking && (
        <DeleteScheduleDialog
          title="Apagar este agendamento?"
          lead="Ele deixa de executar e some da lista. Essa ação não pode ser desfeita."
          name={s.name}
          agent={agent}
          sub={s.kind === 'every' ? `Repete a cada ${s.min >= 60 && s.min % 60 === 0 ? `${s.min / 60} h` : `${s.min} min`}` : `Executa às ${clock(v.nx)} (${fmtShort(v.nx - Date.now())})`}
          bullets={['Não vai mais rodar no horário marcado.', 'O histórico de execuções é apagado junto.', `${agent.config.name} não será avisado do cancelamento.`]}
          onPause={s.paused ? undefined : () => { togglePause(); setAsking(false); }}
          confirmLabel="Apagar agendamento"
          onCancel={() => setAsking(false)}
          onConfirm={drop}
        />
      )}
    </div>
  );
}

function RotDetail({ routine: r, agent, onEdit, onDelete }: { routine: Routine; agent: Agent; onEdit: () => void; onDelete: () => void }) {
  const patch = useRoutinesStore((s) => s.patch);
  const addRun = useRoutinesStore((s) => s.addRun);
  const { sendTo } = useAgentActions();
  const [asking, setAsking] = useState(false);
  const canTest = agent.alive && r.instr.trim().length > 0;
  const test = () => { addRun(r.id, 'test'); void sendTo([agent.id], routineMessage(r)); };
  const KIND = { auto: 'Enviada', late: 'Enviada ao abrir o app', test: 'Teste enviado', skip: 'Pulada (app fechado)' } as const;
  const last = r.runs[0];
  return (
    <div className={styles.detail}>
      <div className={cs.agHero}>
        <span className={`${styles.rotBig} ${r.on ? '' : cs.rotIconOff}`} aria-hidden="true"><Icon name="clock" size={32} /></span>
        <h2 className={cs.agTitle}>{r.name || 'Nova rotina'}</h2>
        <span className={cs.agState} style={r.on ? { background: 'var(--ok-bg)', color: 'var(--ok)' } : undefined}>{r.on ? 'Ativa' : 'Pausada'}</span>
        <span className={cs.agSub}>{scheduleText(r)}</span>
      </div>
      <AgentCard agent={agent} />
      <div className={cs.agBlock}><div className={cs.agLabel}>O que {agent.config.name} faz</div><div className={cs.agAct}>{r.instr || 'Sem instrução ainda.'}</div></div>
      <div className={cs.agBlock}>
        <div className={cs.agLabel}>Detalhes</div>
        <dl className={cs.agDl}>
          <dt>Quando</dt><dd>{scheduleText(r)}</dd>
          <dt>Tipo</dt><dd>Por horário</dd>
          <dt>Última execução</dt><dd>{last ? whenText(last.at) : 'Nunca'}</dd>
          <dt>Execuções</dt><dd>{r.runs.length}</dd>
        </dl>
      </div>
      <div className={cs.agBlock}>
        <div className={cs.agLabel}>Histórico</div>
        {r.runs.length === 0 ? (
          <div className={cs.agNone}>Ainda não executou.</div>
        ) : (
          <ul className={cs.rotRuns}>
            {r.runs.map((u) => (
              <li key={u.at}>
                <Icon name="check" size={15} strokeWidth={2.6} style={{ color: u.kind === 'skip' ? 'var(--muted)' : 'var(--ok)', flex: 'none' }} />
                <span className={cs.rotRunWhen} style={{ fontWeight: 400 }}>{KIND[u.kind]}</span>
                <span className={cs.rotRunMute}>{whenText(u.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={cs.agBtns}>
        <button type="button" className={cs.agBtn} onClick={test} disabled={!canTest} title={canTest ? '' : agent.alive ? 'Escreva a instrução primeiro' : 'O agente não está rodando'}><Icon name="sparkles" size={15} strokeWidth={2.2} />Executar agora</button>
        <button type="button" className={cs.agBtn} onClick={() => patch(r.id, { on: !r.on })}><Icon name={r.on ? 'pause' : 'play'} size={15} strokeWidth={2.2} />{r.on ? 'Pausar' : 'Ativar'}</button>
      </div>
      <button type="button" className={styles.primary} onClick={onEdit}><Icon name="pencil" size={15} strokeWidth={2.2} />Editar rotina</button>
      <button type="button" className={cs.agCancel} onClick={() => setAsking(true)}>Excluir rotina</button>
      {asking && (
        <DeleteScheduleDialog
          title="Apagar esta rotina?"
          lead="Ela deixa de rodar e some da lista. Essa ação não pode ser desfeita."
          name={r.name}
          agent={agent}
          sub={scheduleText(r)}
          bullets={['Não vai mais rodar nos próximos horários.', `${r.runs.length} ${r.runs.length === 1 ? 'execução do histórico será apagada.' : 'execuções do histórico serão apagadas.'}`, 'Dá para criar outra igual depois, mas do zero.']}
          onPause={r.on ? () => { patch(r.id, { on: false }); setAsking(false); } : undefined}
          confirmLabel="Apagar rotina"
          onCancel={() => setAsking(false)}
          onConfirm={onDelete}
        />
      )}
    </div>
  );
}

const SUGG: [string, string][] = [
  ['Resumir e-mails', 'Ler os e-mails novos e me mandar um resumo em tópicos, com o que precisa de resposta primeiro.'],
  ['Checar métricas', 'Abrir o painel de métricas, comparar com o dia anterior e me avisar se algo fugiu do normal.'],
  ['Lista do dia', 'Montar a lista de tarefas do dia com base no calendário e nas conversas recentes.'],
];
const TIMES = ['07:00', '09:00', '12:00', '18:00'];
const STEPS = ['Quem', 'Quando', 'O que fazer', 'Revisar'];

/** Janela de rotina: em passos para criar; tudo numa tela só para editar (com Excluir). */
function RoutineModal({ agents, routine, defaultAgent, onClose, onSaved, onDeleted }: { agents: Agent[]; routine: Routine | null; defaultAgent?: string; onClose: () => void; onSaved: (id: string | null) => void; onDeleted: () => void }) {
  const create = useRoutinesStore((s) => s.create);
  const patch = useRoutinesStore((s) => s.patch);
  const remove = useRoutinesStore((s) => s.remove);
  const isEdit = !!routine;
  const [step, setStep] = useState(0);
  const [agentId, setAgentId] = useState(routine?.agentId ?? defaultAgent ?? agents[0]?.id ?? '');
  const [name, setName] = useState(routine?.name ?? '');
  const [days, setDays] = useState<RoutineDay[]>(routine?.days ?? WEEKDAYS);
  const [time, setTime] = useState(routine?.time ?? '09:00');
  const [instr, setInstr] = useState(routine?.instr ?? '');
  const [quiet, setQuiet] = useState(routine?.silent ?? true);
  const [closed, setClosed] = useState<'late' | 'skip'>(routine?.closed ?? 'late');
  const [delAsk, setDelAsk] = useState(false);
  const agent = agents.find((a) => a.id === agentId);
  const aName = agent?.config.name ?? 'o agente';

  const nd = days.length;
  const okWhen = nd > 0 && !!time;
  const canSave = name.trim().length > 0 && instr.trim().length > 0 && okWhen && !!agent;
  const stepOk = [name.trim().length > 0 && !!agent, okWhen, instr.trim().length > 0, canSave];
  const goOk = isEdit ? canSave : stepOk[step];
  const LAST = 3;
  const tmp = { days, time, on: true } as Routine;
  const summary = okWhen ? scheduleText(tmp) : 'Escolha ao menos um dia';
  const nextTxt = okWhen ? nextRunText(tmp).replace('Ativa. Próxima:', 'Próxima execução:') : 'A rotina precisa de um dia e um horário.';
  const preset = sameDays(days, ALL_DAYS) ? 'todo' : sameDays(days, WEEKDAYS) ? 'uteis' : sameDays(days, WEEKEND) ? 'fds' : 'custom';
  const presets: [string, string, RoutineDay[]][] = [['todo', 'Todo dia', ALL_DAYS], ['uteis', 'Dias úteis', WEEKDAYS], ['fds', 'Fins de semana', WEEKEND]];

  const save = () => {
    if (!canSave) return;
    const data = { agentId, name: name.trim(), instr: instr.trim(), days, time, silent: quiet, closed };
    if (routine) { patch(routine.id, data); onSaved(routine.id); } else onSaved(create(data));
  };
  const go = () => { if (!goOk) return; if (!isEdit && step < LAST) setStep(step + 1); else save(); };
  const back = () => { if (!isEdit && step > 0) setStep(step - 1); else onClose(); };
  const toggleDay = (d: RoutineDay) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);
  const showS = (n: number) => isEdit ? n < 3 || n === 3 : step === n; // editar: tudo numa tela
  const showReview = !isEdit && step === 3;
  const showOpts = isEdit || step === 3;

  return createPortal(
    <ModalLayout titleId="rot-titulo" maxWidth={660} radius={22} onClose={onClose}>
      <div className={styles.mdl}>
        <div className={styles.mdlHead}>
          <span className={styles.mdlIcon} aria-hidden="true"><Icon name="clock" size={22} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span id="rot-titulo" className={styles.mdlTitle}>{isEdit ? 'Editar rotina' : 'Nova rotina'}</span>
            <span className={styles.mdlSub}>{isEdit ? 'Mudanças valem a partir da próxima execução.' : 'Uma tarefa fixa que o agente repete sozinho.'}</span>
          </span>
          <button type="button" className={styles.mdlClose} aria-label="Fechar" onClick={onClose}><Icon name="close" size={18} strokeWidth={2.2} /></button>
        </div>

        {!isEdit && (
          <ol aria-label="Etapas" className={styles.steps}>
            {STEPS.map((l, i) => {
              const cur = i === step;
              const done = i < step;
              return (
                <li key={l} style={{ flex: i === LAST ? '0 0 auto' : '1 1 0' }}>
                  <button type="button" aria-current={cur ? 'step' : undefined} className={styles.stepBtn} style={{ color: cur ? 'var(--text)' : 'var(--muted)', cursor: done ? 'pointer' : 'default' }} onClick={() => done && setStep(i)}>
                    <span className={styles.stepN} style={{ background: cur ? 'var(--switch-on)' : done ? 'var(--ok-bg)' : 'transparent', color: cur ? '#fff' : done ? 'var(--ok)' : 'var(--muted)', borderColor: cur ? 'var(--switch-on)' : done ? 'var(--ok-bg)' : 'var(--border)' }}>{done ? '✓' : i + 1}</span>
                    {l}
                  </button>
                  {i !== LAST && <span className={styles.stepLine} style={{ background: done ? 'var(--switch-on)' : 'var(--border)' }} />}
                </li>
              );
            })}
          </ol>
        )}

        <div className={styles.mdlBody}>
          {showS(0) && (
            <div className={styles.fade} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div className={styles.fld}>
                <div className={styles.fldL}>Quem faz</div>
                <div role="radiogroup" aria-label="Agente" className={styles.agPick}>
                  {agents.map((a) => (
                    <button key={a.id} type="button" role="radio" aria-checked={agentId === a.id} className={`${styles.agOpt} ${agentId === a.id ? styles.agOptOn : ''}`} onClick={() => setAgentId(a.id)}>
                      <Bot color={a.config.color} accessory={a.config.accessory} size={40} label="" round />
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{a.config.name}</span>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{a.config.title ?? engineName(a.config.engine ?? 'claude')}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.fld}>
                <label htmlFor="rot-nome" className={styles.fldL}>Nome</label>
                <input id="rot-nome" className={styles.inp} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Resumo da manhã" />
              </div>
            </div>
          )}

          {showS(1) && (
            <div className={styles.fade}>
              <div className={styles.fld} style={{ gap: 10 }}>
                <div className={styles.fldL}>Quando executar</div>
                <div className={styles.seg2}>
                  <button type="button" className={styles.seg2On}><Icon name="calendar" size={15} />Horário</button>
                  <button type="button" disabled title="Em breve"><Icon name="link" size={15} />Webhook · em breve</button>
                </div>
                <div className={styles.whenCard}>
                  <div className={styles.presets}>
                    {presets.map(([k, label, ds]) => (
                      <button key={k} type="button" aria-pressed={preset === k} className={`${styles.preset} ${preset === k ? styles.presetOn : ''}`} onClick={() => setDays(ds)}>{label}</button>
                    ))}
                    <span className={`${styles.preset} ${preset === 'custom' ? styles.presetOn : ''}`} style={preset === 'custom' ? undefined : { color: 'var(--muted)' }}>Personalizado</span>
                  </div>
                  <div className={styles.dayRow} role="group" aria-label="Dias da semana">
                    {WEEK.map((d) => (
                      <button key={d.id} type="button" aria-pressed={days.includes(d.id)} aria-label={d.full} title={d.full} className={`${styles.dayBtn} ${days.includes(d.id) ? styles.dayOn : ''}`} onClick={() => toggleDay(d.id)}>{d.letter}</button>
                    ))}
                  </div>
                  <div className={styles.timeRow}>
                    <label htmlFor="rot-hora" style={{ fontSize: 13, color: 'var(--muted)' }}>Às</label>
                    <input id="rot-hora" type="time" className={styles.timeInp} value={time} onChange={(e) => setTime(e.target.value)} />
                    <span className={styles.timeChips}>
                      {TIMES.map((h) => (
                        <button key={h} type="button" aria-pressed={time === h} className={`${styles.timeChip} ${time === h ? styles.timeChipOn : ''}`} onClick={() => setTime(h)}>{h}</button>
                      ))}
                    </span>
                  </div>
                  <div className={`${styles.sum} ${okWhen ? '' : styles.sumErr}`}>
                    <Icon name="clock" size={17} style={{ flex: 'none' }} />
                    <span style={{ fontSize: 13, lineHeight: 1.45 }}><b style={{ fontWeight: 600 }}>{summary}</b><br />{nextTxt}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {showS(2) && (
            <div className={styles.fade}>
              <div className={styles.fld}>
                <label htmlFor="rot-instr" className={styles.fldL}>O que fazer</label>
                <textarea id="rot-instr" rows={4} className={styles.ta} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder={`Descreva o que ${aName} deve fazer a cada execução.`} />
                <div className={styles.suggRow}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Sugestões:</span>
                  {SUGG.map(([label, text]) => (
                    <button key={label} type="button" className={styles.sugg} onClick={() => { setInstr(text); if (!name) setName(label); }}>{label}</button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {showOpts && (
            <div className={styles.fade} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div className={styles.fld}>
                <div className={styles.fldL}>Opções</div>
                <div className={styles.opt}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 500 }}>Ficar quieto se não houver novidade</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Só te avisa quando tiver algo a dizer.</span>
                  </span>
                  <Switch label="Ficar quieto se não houver novidade" checked={quiet} onChange={setQuiet} />
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Se o app estiver fechado na hora</div>
                <div role="radiogroup" aria-label="Se o app estiver fechado" className={styles.missed}>
                  {([['late', 'Rodar ao abrir', 'Executa assim que você abrir o app.'], ['skip', 'Pular', 'Ignora essa execução.']] as const).map(([k, title, desc]) => (
                    <button key={k} type="button" role="radio" aria-checked={closed === k} className={`${styles.missedOpt} ${closed === k ? styles.agOptOn : ''}`} onClick={() => setClosed(k)}>
                      <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{title}</span>
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>{desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              {showReview && agent && (
                <div className={styles.review}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Revisão</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Bot color={agent.config.color} accessory={agent.config.accessory} size={34} label="" round />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{name}</span>
                      <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>{aName} · {summary}</span>
                    </span>
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--muted)' }}>{instr}</div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className={styles.mdlFoot}>
          {isEdit && (
            <button type="button" className={styles.footDel} onClick={() => setDelAsk(true)}><Icon name="trash" size={16} strokeWidth={2} />Excluir</button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className={styles.footBack} onClick={back}>{!isEdit && step > 0 ? 'Voltar' : 'Cancelar'}</button>
          <button type="button" className={styles.footGo} aria-disabled={!goOk} style={{ opacity: goOk ? 1 : 0.4, cursor: goOk ? 'pointer' : 'not-allowed' }} onClick={go}>
            {isEdit ? 'Salvar alterações' : step < LAST ? 'Continuar' : 'Criar rotina'}
          </button>
        </div>
        {isEdit && delAsk && routine && agent && (
          <DeleteScheduleDialog
            title="Apagar esta rotina?"
            lead="Ela deixa de rodar e some da lista. Essa ação não pode ser desfeita."
            name={routine.name}
            agent={agent}
            sub={scheduleText(routine)}
            bullets={['Não vai mais rodar nos próximos horários.', `${routine.runs.length} ${routine.runs.length === 1 ? 'execução do histórico será apagada.' : 'execuções do histórico serão apagadas.'}`, 'Dá para criar outra igual depois, mas do zero.']}
            onPause={routine.on ? () => { patch(routine.id, { on: false }); setDelAsk(false); } : undefined}
            confirmLabel="Apagar rotina"
            onCancel={() => setDelAsk(false)}
            onConfirm={() => { remove(routine.id); onDeleted(); }}
          />
        )}
      </div>
    </ModalLayout>,
    document.body,
  );
}
