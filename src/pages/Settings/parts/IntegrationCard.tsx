import { useState, type ReactNode } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { errorMessage } from '@/services/agents';
import styles from '../SettingsPage.module.css';

type Status = { kind: 'idle' | 'testing' | 'ok' | 'err'; text: string };

/** Escolha de provedor (OpenCode): cada provedor tem a sua chave. */
type ProviderPick = {
  value: string;
  options: { id: string; name: string; saved: boolean }[];
  onChange: (id: string) => void;
};

type IntegrationCardProps = {
  id: string;
  icon: ReactNode;
  name: string;
  desc: string;
  /** Há chave salva (para o provedor escolhido, quando há provedores). */
  saved: boolean;
  provider?: ProviderPick;
  /** Rótulo do campo da chave. */
  keyLabel?: string;
  /** Texto quando a chave está salva e nada foi testado ainda. */
  savedText: string;
  onSave: (key: string) => Promise<void>;
  /** Devolve o texto de sucesso; erro vira mensagem em vermelho. */
  onTest: () => Promise<string>;
  onLink: () => void;
};

/** Um serviço externo em Integrações: cabeçalho que abre e fecha, chave, teste e onde pegar a chave. */
export function IntegrationCard({ id, icon, name, desc, saved, provider, keyLabel = 'Chave da API', savedText, onSave, onTest, onLink }: IntegrationCardProps) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' });

  const showInput = !saved || editing;
  const panelId = `painel-${id}`;
  const inputId = `chave-${id}`;

  const reset = () => {
    setEditing(false);
    setKey('');
    setShow(false);
    setStatus({ kind: 'idle', text: '' });
  };

  const save = async () => {
    if (!key.trim()) {
      setStatus({ kind: 'err', text: 'Cole uma chave antes de salvar.' });
      return;
    }
    setBusy(true);
    try {
      await onSave(key);
      reset();
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setStatus({ kind: 'testing', text: 'Testando conexão…' });
    try {
      setStatus({ kind: 'ok', text: await onTest() });
    } catch (e) {
      setStatus({ kind: 'err', text: errorMessage(e) });
    }
  };

  const badge =
    status.kind === 'ok' && !showInput
      ? { text: 'Conectado', cls: styles.badgeOk }
      : saved
        ? { text: 'Chave salva', cls: styles.badgeNeutral }
        : { text: 'Sem chave', cls: styles.badgeWarn };

  const statusText = showInput
    ? status.kind === 'err'
      ? status.text
      : 'A chave fica salva neste computador.'
    : status.kind === 'idle'
      ? savedText
      : status.text;
  const statusColor = status.kind === 'ok' ? 'var(--ok)' : status.kind === 'err' ? 'var(--danger)' : 'var(--muted)';

  return (
    <div className={styles.intCard}>
      <button type="button" className={styles.intToggle} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}>
        <span className={styles.intIcon} aria-hidden="true">{icon}</span>
        <span className={styles.intText}>
          <span className={styles.prefTitle}>{name}</span>
          <span className={styles.prefHint}>{desc}</span>
        </span>
        <span className={`${styles.badge} ${badge.cls}`}>
          <span className={styles.badgeDot} aria-hidden="true" />
          {badge.text}
        </span>
        <span className={`${styles.chev} ${open ? styles.chevOpen : ''}`} aria-hidden="true">
          <Icon name="chevron" size={18} strokeWidth={2.2} />
        </span>
      </button>

      {open && (
        <div id={panelId} className={styles.intPanel}>
          {provider && (
            <div className={styles.intField}>
              <label htmlFor={`prov-${id}`} className={styles.keyLabel}>Provedor</label>
              <div className={styles.selectWrap}>
                <select
                  id={`prov-${id}`}
                  className={styles.select}
                  value={provider.value}
                  onChange={(e) => {
                    reset();
                    provider.onChange(e.target.value);
                  }}
                >
                  {provider.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                      {o.saved ? ' · chave salva' : ''}
                    </option>
                  ))}
                </select>
                <span className={styles.selectChev} aria-hidden="true">
                  <Icon name="chevron" size={16} strokeWidth={2.2} />
                </span>
              </div>
            </div>
          )}

          {showInput ? (
            <div className={styles.intField}>
              <label htmlFor={inputId} className={styles.keyLabel}>{keyLabel}</label>
              <div className={styles.keyBox} style={{ borderColor: status.kind === 'err' ? 'var(--danger)' : undefined }}>
                <input
                  id={inputId}
                  type={show ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value);
                    setStatus({ kind: 'idle', text: '' });
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && void save()}
                  placeholder="Cole sua chave aqui"
                  autoComplete="off"
                  spellCheck={false}
                  className={styles.input}
                />
                <IconButton label={show ? 'Esconder chave' : 'Mostrar chave'} tone="muted" size={38} onClick={() => setShow((v) => !v)}>
                  <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
                </IconButton>
              </div>
              <div className={styles.intActions}>
                <Button variant="primary" size="lg" disabled={busy} onClick={() => void save()}>Salvar chave</Button>
                {saved && editing && <Button size="lg" onClick={reset}>Cancelar</Button>}
              </div>
            </div>
          ) : (
            <div className={styles.intActions}>
              <Button size="lg" onClick={() => void test()}>
                {status.kind === 'testing' && <span className={styles.spin} aria-hidden="true" />}
                Testar conexão
              </Button>
              <Button size="lg" onClick={() => { reset(); setEditing(true); }}>
                <Icon name="key" size={15} />
                Alterar chave
              </Button>
            </div>
          )}

          <div className={styles.statusRow}>
            <span role="status" className="selectable" style={{ color: statusColor, fontWeight: 500 }}>{statusText}</span>
            <button type="button" className={styles.link} onClick={onLink}>Onde pego minha chave?</button>
          </div>
        </div>
      )}
    </div>
  );
}
