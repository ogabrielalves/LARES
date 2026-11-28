import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Switch } from '@/components/atoms/Switch';
import {
  memoryAdd,
  memoryClear,
  memoryDelete,
  memoryEdit,
  memorySetEnabled,
  MEMORY_MAX_CHARS,
  type Memory,
  type MemoryView,
} from '@/services/memory';
import styles from '../ClaudeSettingsPage.module.css';

const LONG = 90;
const DAY = 86_400_000;

function when(at: number): string {
  const diff = Date.now() - at;
  if (diff < 60_000) return 'agora';
  if (diff < 3_600_000) return `há ${Math.floor(diff / 60_000)} min`;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (at >= start.getTime()) return 'hoje';
  if (at >= start.getTime() - DAY) return 'ontem';
  const days = Math.ceil((start.getTime() - at) / DAY);
  return days < 30 ? `há ${days} dias` : new Date(at).toLocaleDateString('pt-BR');
}

const errText = (e: unknown) => (typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

type MemoryTabProps = {
  agentId: string;
  name: string;
  memory: MemoryView | null;
  /** Lê a memória de novo do disco (depois de cada mudança). */
  reload: () => void;
};

/** Seção Memória: o que o agente guarda entre conversas. Muda na hora, sem Salvar. */
export function MemoryTab({ agentId, name, memory, reload }: MemoryTabProps) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  const run = async (op: () => Promise<unknown>) => {
    setError('');
    try {
      await op();
    } catch (e) {
      setError(errText(e));
    }
    reload();
  };

  if (!memory) return <div className={styles.panel} />;
  const items = [...memory.items].reverse(); // mais nova primeiro
  const count = `${items.length} ${items.length === 1 ? 'memória' : 'memórias'}`;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    void run(async () => {
      await memoryAdd(agentId, text);
      setDraft('');
    });
  };

  const save = (m: Memory) => {
    const text = editText.trim();
    if (!text) return;
    void run(async () => {
      await memoryEdit(agentId, m.id, text);
      setEditing(null);
    });
  };

  return (
    <div className={`${styles.panel} ${styles.panelMemory}`}>
      <p className={styles.note}>O que {name} guarda entre conversas. Ele registra sozinho e você pode adicionar, editar ou apagar.</p>

      <div className={styles.behRow}>
        <span className={styles.behIcon} aria-hidden="true">
          <Icon name="bulb" size={18} />
        </span>
        <div className={styles.behText}>
          <div className={styles.behTitle}>Registrar memórias</div>
          <div className={styles.behHint}>
            {memory.enabled ? 'Lembra o que aprende nas conversas.' : 'Não registra nada novo. As memórias atuais continuam guardadas.'}
          </div>
        </div>
        <Switch label="Registrar memórias" checked={memory.enabled} onChange={(v) => void run(() => memorySetEnabled(agentId, v))} />
      </div>

      <form className={styles.memAdd} onSubmit={add}>
        <input
          className={`${styles.memInput} selectable`}
          value={draft}
          maxLength={MEMORY_MAX_CHARS}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Adicionar uma memória…"
          aria-label="Nova memória"
        />
        <Button type="submit" variant={draft.trim() ? 'primary' : 'secondary'} size="lg" disabled={!draft.trim()}>
          Adicionar
        </Button>
      </form>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.memHead}>
        <span className={styles.groupTitle}>Memórias</span>
        <span className={styles.memCount}>{count}</span>
        {items.length > 0 && (
          <button
            type="button"
            className={styles.memClear}
            onClick={() => {
              if (!confirmClear) return setConfirmClear(true);
              setConfirmClear(false);
              void run(() => memoryClear(agentId));
            }}
          >
            {confirmClear ? 'Clique de novo para apagar' : 'Apagar todas'}
          </button>
        )}
      </div>

      {items.length > 0 ? (
        <ul className={styles.memList}>
          {items.map((m) => {
            const isOpen = !!open[m.id];
            const long = m.text.length > LONG;
            return (
              <li key={m.id} className={styles.memItem}>
                {editing === m.id ? (
                  <div className={styles.memEdit}>
                    <textarea
                      className={`${styles.memArea} selectable`}
                      rows={4}
                      value={editText}
                      maxLength={MEMORY_MAX_CHARS}
                      onChange={(e) => setEditText(e.target.value)}
                      aria-label="Editar memória"
                      autoFocus
                    />
                    <div className={styles.memEditBar}>
                      <Button onClick={() => setEditing(null)}>Cancelar</Button>
                      <Button variant="primary" disabled={!editText.trim()} onClick={() => save(m)}>
                        Salvar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.memRow}>
                    <div className={styles.memBody}>
                      <div className={`${styles.memText} ${isOpen ? '' : styles.memClamp} selectable`}>{m.text}</div>
                      <div className={styles.memMeta}>
                        <span>
                          {m.by === 'agent' ? 'Aprendida na conversa' : 'Adicionada por você'} · {when(m.at)}
                        </span>
                        {long && (
                          <button type="button" className={styles.memMore} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [m.id]: !isOpen })}>
                            {isOpen ? 'Ler menos' : 'Ler mais'}
                          </button>
                        )}
                      </div>
                    </div>
                    <IconButton
                      label="Editar memória"
                      tone="muted"
                      size={34}
                      onClick={() => {
                        setEditing(m.id);
                        setEditText(m.text);
                      }}
                    >
                      <Icon name="pencil" size={16} />
                    </IconButton>
                    <IconButton label="Apagar memória" tone="muted" size={34} onClick={() => void run(() => memoryDelete(agentId, m.id))}>
                      <Icon name="trash" size={16} />
                    </IconButton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.memEmpty}>Nenhuma memória ainda. Quando {name} aprender algo sobre você ou o projeto, aparece aqui.</div>
      )}
    </div>
  );
}
