import { useMemo, useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { CopyButton } from '@/components/molecules/CopyButton';
import { Markdown } from '@/components/molecules/Markdown';
import { useAgentActions } from '@/hooks/useAgentActions';
import { openPath } from '@/services/agents';
import { useUiStore } from '@/stores/uiStore';
import type { ChatItem, Decision, PendingPermission, ToolInput } from '@/types/agent';
import { fileBaseName } from '@/utils/attachments';
import { diffStats, lineDiff, type DiffLine } from '@/utils/diff';
import { isComputerTool, isShellTool, MEMORY_SAVE_TOOL, summarizeTool, toolName, VAULT_SAVE_TOOL } from '@/utils/labels';
import styles from './Interactions.module.css';

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Ferramentas que mexem em arquivos: viram um diff em vez de uma linha na Atividade. */
export const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
/** Ferramentas que viram cartão próprio (ou somem: a resposta fica registrada como decisão). */
// vault_save e memory_save viram cartões próprios (agentReducer), não um cartão de ferramenta.
export const HIDDEN_TOOLS = new Set(['TodoWrite', 'AskUserQuestion', 'ExitPlanMode', VAULT_SAVE_TOOL, MEMORY_SAVE_TOOL]);

/** Caminho curto para mostrar: relativo à pasta do projeto quando estiver dentro dela. */
export function shortPath(path: string, project: string): string {
  if (project && path.startsWith(project)) return path.slice(project.length).replace(/^[\\/]+/, '') || fileBaseName(path);
  return path;
}

// ---------- Plano (TodoWrite) ----------

type Todo = { content: string; status: string; activeForm?: string };

/** `active`: o agente está trabalhando agora (senão a tarefa em andamento não gira). */
export function PlanCard({ input, active = true }: { input: ToolInput; active?: boolean }) {
  const todos = (Array.isArray(input.todos) ? input.todos : []).filter((t): t is Todo => !!t && typeof (t as Todo).content === 'string');
  if (todos.length === 0) return null;
  const done = todos.filter((t) => t.status === 'completed').length;
  return (
    <div className={styles.card}>
      <div className={styles.cardBar}>
        <span className={styles.kicker}>Plano</span>
        <span className={styles.barRight}>
          {done} de {todos.length} concluídos
        </span>
      </div>
      <ul className={styles.plan}>
        {todos.map((t, i) => {
          const st = t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'run' : 'todo';
          return (
            <li key={i} data-state={st}>
              {st === 'done' && <Icon name="check" size={16} strokeWidth={2.8} />}
              {st === 'run' && (active ? <span className={styles.spin} aria-label="Em andamento" /> : <span className={`${styles.ring} ${styles.ringHalf}`} aria-label="Em andamento" />)}
              {st === 'todo' && <span className={styles.ring} aria-hidden="true" />}
              <span>{st === 'run' && t.activeForm ? t.activeForm : t.content}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------- Decisão já tomada ----------

export function DecisionRow({ d, agentId }: { d: Decision; agentId?: string }) {
  const openModal = useUiStore((s) => s.openModal);
  if (d.tone === 'memory' && agentId) {
    return (
      <button
        type="button"
        className={`${styles.answer} ${styles.vault}`}
        title="Abrir a Memória do agente"
        onClick={() => openModal({ name: 'claudeSettings', id: agentId, tab: 'mem' })}
      >
        <Icon name="bulb" size={16} strokeWidth={2.4} />
        <span>
          <strong>{d.title}</strong> {d.note}
        </span>
        <Icon name="external" size={14} />
      </button>
    );
  }
  if (d.tone === 'vault') {
    return (
      <button
        type="button"
        className={`${styles.answer} ${styles.vault}`}
        title="Abrir o Cofre"
        onClick={() => openModal({ name: 'settings', tab: 'cofre' })}
      >
        <Icon name="lock" size={16} strokeWidth={2.4} />
        <span>
          <strong>{d.title}</strong> {d.note}
        </span>
        <Icon name="external" size={14} />
      </button>
    );
  }
  if (d.tone === 'answer') {
    return (
      <div className={styles.answer}>
        <Icon name="check" size={16} strokeWidth={2.8} />
        <span>
          <strong>{d.title}</strong> {d.note}
        </span>
      </div>
    );
  }
  return (
    <div className={styles.decision} data-tone={d.tone}>
      <span className={styles.decisionIcon} aria-hidden="true">
        <Icon name={d.tone === 'allow' ? 'check' : 'close'} size={13} strokeWidth={3} />
      </span>
      <span>
        <strong>{d.title}</strong> {d.note && <span className={styles.muted}>{d.note}</span>}
      </span>
    </div>
  );
}

// ---------- Permissão de ferramenta ----------

function riskOf(tool: string): string {
  if (isShellTool(tool)) return 'Roda um comando';
  if (EDIT_TOOLS.has(tool)) return 'Altera arquivos';
  if (tool === 'WebFetch' || tool === 'WebSearch') return 'Acessa a internet';
  if (isComputerTool(tool)) return 'Usa a tela';
  return 'Precisa de você';
}

type CardProps = { agentId: string; name: string; permission: PendingPermission; project: string };

export function PermissionCard({ agentId, name, permission, project }: CardProps) {
  const { respond } = useAgentActions();
  const { requestId, toolName: tool, input } = permission;
  const summary = summarizeTool(tool, input);
  const shell = isShellTool(tool);
  const what = summary ? shortPath(summary, project) : '';
  const answer = (allow: boolean, always = false) =>
    void respond(agentId, requestId, allow, {
      always,
      decision: allow
        ? { tone: 'allow', title: always ? 'Sempre permitido neste projeto.' : 'Permitido uma vez.', note: `${toolName(tool)}${what ? `: ${what}` : ''}` }
        : { tone: 'deny', title: 'Negado.', note: `${name} vai tentar outro caminho.` },
      reason: allow ? undefined : 'denied',
    });
  return (
    <div className={`${styles.card} ${styles.pending}`}>
      <div className={styles.permHead}>
        <span className={styles.permIcon} aria-hidden="true">
          <Icon name="shield" size={19} />
        </span>
        <div className={styles.permText}>
          <div className={styles.permTitle}>{name} pede permissão</div>
          <div className={styles.muted}>{permission.description || `Quer usar ${toolName(tool)}.`}</div>
        </div>
        <span className={styles.risk}>{riskOf(tool)}</span>
      </div>
      {what && (
        <div className={`${styles.cmd} selectable`}>
          {shell && <span className={styles.prompt}>$ </span>}
          {what}
        </div>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.btnPrim} onClick={() => answer(true)}>
          Permitir uma vez
        </button>
        {permission.canRemember && (
          <button type="button" className={styles.btn} onClick={() => answer(true, true)}>
            Sempre permitir neste projeto
          </button>
        )}
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => answer(false)}>
          Negar
        </button>
      </div>
    </div>
  );
}

// ---------- Aprovação de plano (modo Planejar) ----------

export function PlanApprovalCard({ agentId, permission }: { agentId: string; permission: PendingPermission }) {
  const { respond } = useAgentActions();
  const plan = str(permission.input.plan);
  return (
    <div className={`${styles.card} ${styles.pending}`}>
      <div className={styles.permHead}>
        <span className={styles.permIcon} aria-hidden="true">
          <Icon name="file" size={19} />
        </span>
        <div className={styles.permText}>
          <div className={styles.permTitle}>O plano está pronto</div>
          <div className={styles.muted}>Confira e diga se pode executar.</div>
        </div>
      </div>
      {plan && (
        <div className={styles.planText}>
          <Markdown text={plan} />
        </div>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.btnPrim}
          onClick={() => void respond(agentId, permission.requestId, true, { decision: { tone: 'allow', title: 'Plano aprovado.', note: 'Pode executar.' } })}
        >
          Aprovar plano
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={() =>
            void respond(agentId, permission.requestId, false, {
              reason: 'planChanges',
              decision: { tone: 'deny', title: 'Ajustes pedidos.', note: 'O plano não foi executado.' },
            })
          }
        >
          Pedir ajustes
        </button>
      </div>
    </div>
  );
}

// ---------- Perguntas (AskUserQuestion): escolha única ou múltipla ----------

type Question = { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] };
const OTHER = '__outra__';
const REC = /\s*\((recommended|recomendad[oa])\)\s*$/i;

function readQuestions(input: ToolInput): Question[] {
  const qs = input.questions;
  if (!Array.isArray(qs)) return [];
  return qs.filter((q): q is Question => !!q && typeof (q as Question).question === 'string' && Array.isArray((q as Question).options));
}

type Pick = { sel: string[]; other: string };

export function QuestionCard({ agentId, permission }: { agentId: string; permission: PendingPermission }) {
  const { respond } = useAgentActions();
  const questions = useMemo(() => readQuestions(permission.input), [permission.input]);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const get = (q: Question): Pick => picks[q.question] ?? { sel: [], other: '' };
  const answerOf = (q: Question): string => {
    const p = get(q);
    const labels = p.sel.filter((s) => s !== OTHER);
    if (p.sel.includes(OTHER) && p.other.trim()) labels.push(p.other.trim());
    return labels.join(', ');
  };
  const ready = questions.length > 0 && questions.every((q) => answerOf(q));

  const toggle = (q: Question, key: string) =>
    setPicks((cur) => {
      const p = cur[q.question] ?? { sel: [], other: '' };
      const sel = q.multiSelect ? (p.sel.includes(key) ? p.sel.filter((s) => s !== key) : [...p.sel, key]) : [key];
      return { ...cur, [q.question]: { ...p, sel } };
    });

  const confirm = () => {
    if (!ready) return;
    const answers = Object.fromEntries(questions.map((q) => [q.question, answerOf(q)]));
    void respond(agentId, permission.requestId, true, {
      updatedInput: { ...permission.input, answers },
      decision: { tone: 'answer', title: 'Você escolheu:', note: questions.map((q) => answerOf(q)).join(' · ') },
    });
  };

  const count = questions.reduce((n, q) => n + get(q).sel.length, 0);
  return (
    <div className={`${styles.card} ${styles.pad}`}>
      {questions.map((q, qi) => {
        const p = get(q);
        const multi = !!q.multiSelect;
        const options = [...q.options.map((o) => ({ key: o.label, label: o.label.replace(REC, ''), desc: o.description, rec: REC.test(o.label) })), { key: OTHER, label: 'Outra resposta', desc: 'Escreva o que você prefere.', rec: false }];
        return (
          <div key={q.question} className={styles.question}>
            <span className={styles.kicker}>{q.header ? `${q.header} · ` : ''}{multi ? 'Escolha uma ou mais' : 'Escolha uma opção'}</span>
            <div className={styles.qText}>{q.question}</div>
            <div role={multi ? 'group' : 'radiogroup'} aria-label={q.question} className={styles.options}>
              {options.map((o) => {
                const on = p.sel.includes(o.key);
                return (
                  <div key={o.key} className={`${styles.option} ${on ? styles.optionOn : ''}`}>
                    <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} className={styles.optionBtn} onClick={() => toggle(q, o.key)}>
                      <span className={`${styles.mark} ${multi ? styles.box : ''}`} aria-hidden="true">
                        {on && <Icon name="check" size={11} strokeWidth={3.5} />}
                      </span>
                      <span className={styles.optionText}>
                        <span className={styles.optionLabel}>
                          {o.label}
                          {o.rec && <span className={styles.rec}>Recomendado</span>}
                        </span>
                        {o.desc && <span className={styles.optionDesc}>{o.desc}</span>}
                      </span>
                    </button>
                    {o.key === OTHER && on && (
                      <div className={styles.otherBox}>
                        <label htmlFor={`outra-${permission.requestId}-${qi}`} className={styles.srOnly}>
                          Sua resposta
                        </label>
                        <input
                          id={`outra-${permission.requestId}-${qi}`}
                          type="text"
                          className={`${styles.otherInput} selectable`}
                          placeholder="Escreva sua resposta…"
                          value={p.other}
                          autoFocus
                          onChange={(e) => setPicks((cur) => ({ ...cur, [q.question]: { ...get(q), other: e.target.value } }))}
                          onKeyDown={(e) => e.key === 'Enter' && confirm()}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className={styles.confirmRow}>
        <span className={styles.muted}>
          {ready ? '' : questions.some((q) => q.multiSelect) ? (count === 0 ? 'Nenhum selecionado' : `${count} selecionado${count === 1 ? '' : 's'}`) : 'Escolha uma opção para continuar.'}
        </span>
        <button type="button" className={ready ? styles.btnPrim : styles.btnOff} disabled={!ready} onClick={confirm}>
          Confirmar{questions.some((q) => q.multiSelect) && count > 0 ? ` (${count})` : ''}
        </button>
      </div>
    </div>
  );
}

// ---------- Diff de arquivo (Edit / MultiEdit / Write) ----------

function diffOf(tool: string, input: ToolInput): DiffLine[] {
  if (tool === 'Edit') return lineDiff(str(input.old_string), str(input.new_string));
  if (tool === 'MultiEdit' && Array.isArray(input.edits)) {
    return input.edits.flatMap((e, i) => {
      const ed = (e ?? {}) as Record<string, unknown>;
      const part = lineDiff(str(ed.old_string), str(ed.new_string));
      return i === 0 ? part : [{ kind: 'ctx' as const, text: '⋯' }, ...part];
    });
  }
  if (tool === 'Write') return lineDiff('', str(input.content));
  if (tool === 'NotebookEdit') return lineDiff('', str(input.new_source));
  return [];
}

const PREVIEW_LINES = 14;

/** Quantas linhas uma edição adiciona e remove (para a linha da Atividade). */
export function editStats(tool: string, input: ToolInput) {
  return diffStats(diffOf(tool, input));
}

/** Só as linhas do diff, para abrir dentro da Atividade. */
export function DiffPreview({ tool, input }: { tool: string; input: ToolInput }) {
  const [all, setAll] = useState(false);
  const lines = useMemo(() => diffOf(tool, input), [tool, input]);
  const shown = all ? lines : lines.slice(0, PREVIEW_LINES);
  return (
    <div className={`${styles.diff} ${styles.diffInline}`}>
      <div className={`${styles.diffBody} selectable`}>
        {shown.map((l, i) => (
          <div key={i} className={styles.diffLine} data-kind={l.kind}>
            <span className={styles.diffSign}>{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</span>
            <span className={styles.diffText}>{l.text || ' '}</span>
          </div>
        ))}
        {lines.length > PREVIEW_LINES && (
          <button type="button" className={styles.diffMore} onClick={() => setAll((v) => !v)}>
            {all ? 'Mostrar menos' : `Ver tudo (${lines.length} linhas)`}
          </button>
        )}
      </div>
    </div>
  );
}

type DiffCardProps = {
  tool: string;
  input: ToolInput;
  project: string;
  /** Pedido pendente (modo Perguntar antes): mostra Aplicar / Rejeitar. */
  pending?: { agentId: string; permission: PendingPermission };
  /** Já executada: undefined = rodando, string = resultado. */
  result?: string;
  isError?: boolean;
};

export function DiffCard({ tool, input, project, pending, result, isError }: DiffCardProps) {
  const { respond } = useAgentActions();
  const [all, setAll] = useState(false);
  const lines = useMemo(() => diffOf(tool, input), [tool, input]);
  const { add, del } = diffStats(lines);
  const path = str(input.file_path) || str(input.notebook_path);
  const shown = all ? lines : lines.slice(0, PREVIEW_LINES);
  const answer = (allow: boolean, always = false) =>
    pending &&
    void respond(pending.agentId, pending.permission.requestId, allow, {
      always,
      decision: allow
        ? { tone: 'allow', title: always ? 'Edições sempre permitidas neste projeto.' : 'Mudanças aplicadas.', note: fileBaseName(path) }
        : { tone: 'deny', title: 'Mudanças rejeitadas.', note: 'Nada foi alterado.' },
      reason: allow ? undefined : 'editsRejected',
    });

  return (
    <div className={styles.diff}>
      <div className={styles.diffBar}>
        <Icon name="file" size={14} />
        <span className={styles.diffPath} title={path}>{shortPath(path, project)}</span>
        {tool === 'Write' && <span className={styles.diffTag}>novo conteúdo</span>}
        <span className={styles.diffAdd}>+{add}</span>
        <span className={styles.diffDel}>−{del}</span>
      </div>
      <div className={`${styles.diffBody} selectable`}>
        {shown.map((l, i) => (
          <div key={i} className={styles.diffLine} data-kind={l.kind}>
            <span className={styles.diffSign}>{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</span>
            <span className={styles.diffText}>{l.text || ' '}</span>
          </div>
        ))}
        {lines.length > PREVIEW_LINES && (
          <button type="button" className={styles.diffMore} onClick={() => setAll((v) => !v)}>
            {all ? 'Mostrar menos' : `Ver tudo (${lines.length} linhas)`}
          </button>
        )}
      </div>
      <div className={styles.diffFoot}>
        {pending ? (
          <>
            <button type="button" className={styles.diffApply} onClick={() => answer(true)}>
              Aplicar mudanças
            </button>
            <button type="button" className={styles.diffReject} onClick={() => answer(false)}>
              Rejeitar
            </button>
            {pending.permission.canRemember && (
              <button type="button" className={styles.diffLink} onClick={() => answer(true, true)}>
                Sempre permitir edições neste projeto
              </button>
            )}
          </>
        ) : result === undefined ? (
          <span className={styles.diffState}>
            <span className={styles.spin} aria-hidden="true" />
            Aplicando…
          </span>
        ) : isError ? (
          <span className={styles.diffState} data-tone="err" title={result}>
            <Icon name="close" size={15} strokeWidth={2.8} />
            Não foi aplicado
          </span>
        ) : (
          <span className={styles.diffState} data-tone="ok">
            <Icon name="check" size={15} strokeWidth={2.8} />
            Mudanças aplicadas
          </span>
        )}
      </div>
    </div>
  );
}

// ---------- Erro ----------

type ErrorCardProps = { text: string; canRetry: boolean; onRetry: () => void };

export function ErrorCard({ text, canRetry, onRetry }: ErrorCardProps) {
  const [full, setFull] = useState(false);
  const lines = text.trim().split('\n');
  const first = lines[0].length > 140 ? `${lines[0].slice(0, 140)}…` : lines[0];
  const long = lines.length > 4 || text.length > 400;
  return (
    <div className={styles.err} role="alert">
      <div className={styles.permHead}>
        <span className={styles.errIcon} aria-hidden="true">
          <Icon name="alertCircle" size={18} strokeWidth={2.2} />
        </span>
        <div className={styles.permText}>
          <div className={styles.errTitle}>Algo deu errado</div>
          <div className={styles.muted}>{first}</div>
        </div>
      </div>
      {(lines.length > 1 || text.length > 140) && (
        <div className={`${styles.errDetail} selectable`} style={full ? undefined : { maxHeight: 96 }}>
          {text}
        </div>
      )}
      <div className={styles.actionsTight}>
        <button type="button" className={styles.btnPrim} disabled={!canRetry} onClick={onRetry}>
          <Icon name="replay" size={15} strokeWidth={2.2} />
          Tentar de novo
        </button>
        {long && (
          <button type="button" className={styles.btn} onClick={() => setFull((v) => !v)}>
            {full ? 'Mostrar menos' : 'Ver log completo'}
          </button>
        )}
        <CopyButton text={text} className={styles.errCopy} />
      </div>
    </div>
  );
}

// ---------- Arquivos gerados ----------

const tileOf = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'blue';
  if (['md', 'txt', 'csv', 'json', 'html', 'yml', 'yaml'].includes(ext)) return 'green';
  return 'violet';
};
const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`);

export type GeneratedFile = { path: string; bytes: number };

export function FilesCard({ files, project }: { files: GeneratedFile[]; project: string }) {
  const [err, setErr] = useState('');
  const open = (path: string, reveal = false) => {
    setErr('');
    void openPath(path, reveal).catch(() => setErr('Não consegui abrir. O arquivo pode ter sido movido ou apagado.'));
  };
  return (
    <div className={styles.card}>
      <div className={styles.filesHead}>
        <span className={styles.filesTitle}>Arquivos gerados</span>
        <span className={styles.count}>{files.length}</span>
        <button type="button" className={styles.smallBtn} onClick={() => open(files[0].path, true)}>
          <Icon name="folder" size={14} />
          Abrir pasta
        </button>
      </div>
      <ul className={styles.files}>
        {files.map((f) => {
          const name = fileBaseName(f.path);
          return (
            <li key={f.path}>
              <span className={styles.tile} data-tile={tileOf(name)} aria-hidden="true">
                <Icon name="file" size={20} strokeWidth={1.9} />
              </span>
              <div className={styles.fileText}>
                <div className={styles.fileName} title={f.path}>{name}</div>
                <div className={styles.fileMeta}>
                  {sizeOf(f.bytes)} · {shortPath(f.path, project).replace(/[\\/]?[^\\/]+$/, '') || 'pasta do projeto'}
                </div>
              </div>
              <button type="button" className={styles.iconBtn} aria-label={`Mostrar ${name} na pasta`} title="Mostrar na pasta" onClick={() => open(f.path, true)}>
                <Icon name="folder" size={17} />
              </button>
              <button type="button" className={styles.iconBtn} aria-label={`Abrir ${name}`} title="Abrir" onClick={() => open(f.path)}>
                <Icon name="external" size={17} />
              </button>
            </li>
          );
        })}
      </ul>
      {err && <p className={styles.fileErr} role="alert">{err}</p>}
    </div>
  );
}

/**
 * Extensões de arquivo "para entregar" (documentos, planilhas, imagens, mídia, pacotes).
 * Código e configuração do projeto (.ts, .rs, .json, .md, .html...) ficam de fora: são
 * mudanças de trabalho e aparecem só na Atividade.
 */
const DELIVERABLE_EXT = new Set([
  'pdf', 'txt', 'rtf', 'doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'csv', 'ppt', 'pptx', 'odp', 'epub',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg',
  'mp3', 'wav', 'ogg', 'm4a', 'flac', 'mp4', 'mov', 'webm', 'mkv', 'avi',
  'zip', '7z', 'rar', 'tar', 'gz',
]);

/** Arquivo que vale mostrar como "gerado" (algo que você pediu para receber, não código mexido). */
export function isDeliverable(path: string): boolean {
  const ext = fileBaseName(path).split('.').pop()?.toLowerCase() ?? '';
  return DELIVERABLE_EXT.has(ext);
}

/** Arquivos para entregar que o agente criou com sucesso num bloco de respostas (o último conteúdo de cada um). */
export function generatedFiles(tools: ToolItem[]): GeneratedFile[] {
  const out = new Map<string, number>();
  for (const t of tools) {
    if (t.name !== 'Write' || t.result === undefined || t.isError || !isDeliverable(str(t.input.file_path))) continue;
    const path = str(t.input.file_path);
    if (path) out.set(path, new Blob([str(t.input.content)]).size);
  }
  return [...out.entries()].map(([path, bytes]) => ({ path, bytes }));
}

// ---------- Ações da última resposta ----------

export function MessageActions({ text, canRetry, onRetry }: { text: string; canRetry: boolean; onRetry: () => void }) {
  return (
    <div className={styles.msgActions}>
      {text && <CopyButton text={text} className={styles.msgBtn} />}
      <button type="button" className={styles.msgBtn} aria-label="Gerar de novo" title="Gerar de novo (reenvia sua última mensagem)" disabled={!canRetry} onClick={onRetry}>
        <Icon name="replay" size={16} />
      </button>
    </div>
  );
}

export function QuickReplies({ options, disabled, onPick }: { options: string[]; disabled: boolean; onPick: (text: string) => void }) {
  return (
    <div className={styles.quick}>
      {options.map((o, i) => (
        <button key={o} type="button" className={i === 0 ? styles.quickPrim : styles.quickBtn} disabled={disabled} onClick={() => onPick(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}
