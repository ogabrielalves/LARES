import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Switch } from '@/components/atoms/Switch';
import { errorMessage } from '@/services/agents';
import { vaultSave } from '@/services/vault';
import styles from './Vault.module.css';
import { useT } from '@/i18n';

/** Rascunho do item. `keepValue`: editando um secreto, valor vazio mantém o salvo. */
export type ItemForm = { id: number | null; name: string; value: string; note: string; secret: boolean; keepValue?: boolean };

/**
 * Caixa por cima das configurações. Esc fecha só ela (não as configurações).
 * Vai direto no <body>: dentro da janela de Configurações (que tem animação/transform) o
 * `position: fixed` ficaria preso à altura dela e a caixa precisaria rolar.
 */
function Overlay({ titleId, role = 'dialog', maxWidth, onClose, children }: {
  titleId: string;
  role?: 'dialog' | 'alertdialog';
  maxWidth: number;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role={role} aria-modal="true" aria-labelledby={titleId} className={styles.dialog} style={{ maxWidth }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ItemDialog({ initial, onClose, onSaved }: { initial: ItemForm; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [f, setF] = useState(initial);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const isNew = initial.id === null;

  useEffect(() => nameRef.current?.focus(), []);

  const set = (patch: Partial<ItemForm>) => {
    setF((x) => ({ ...x, ...patch }));
    setErr('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setErr(t('vault.err.name'));
    if (!f.value && !f.keepValue) return setErr(t('vault.err.value'));
    setSaving(true);
    try {
      await vaultSave({ id: f.id, name: f.name, value: f.value, note: f.note, secret: f.secret });
      onSaved();
    } catch (x) {
      setErr(errorMessage(x));
      setSaving(false);
    }
  };

  const nameErr = err === t('vault.err.name');
  const valueErr = err === t('vault.err.value');

  return (
    <Overlay titleId="cf-titulo" maxWidth={560} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className={styles.form}>
        <div className={styles.dlgTop}>
          <h2 id="cf-titulo" className={styles.dlgTitle}>{isNew ? t('vault.dialog.new') : t('vault.dialog.edit')}</h2>
          <IconButton label={t('common.close')} tone="muted" size={36} onClick={onClose}>
            <Icon name="close" size={16} />
          </IconButton>
        </div>
        <div className={styles.dlgBody}>
          <div className={styles.field}>
            <label htmlFor="cf-k" className={styles.label}>{t('vault.field.name')}</label>
            <input
              ref={nameRef}
              id="cf-k"
              type="text"
              value={f.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="EX: DEEPSEEK_API_KEY"
              autoComplete="off"
              spellCheck={false}
              className={`${styles.textInput} ${styles.mono} ${nameErr ? styles.invalid : ''}`}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="cf-v" className={styles.label}>{t('vault.field.value')}</label>
            <div className={`${styles.valueBox} ${valueErr ? styles.invalid : ''}`}>
              <input
                id="cf-v"
                type={show ? 'text' : 'password'}
                value={f.value}
                onChange={(e) => set({ value: e.target.value })}
                placeholder={f.keepValue ? t('vault.placeholder.keep') : t('vault.placeholder.value')}
                autoComplete="off"
                spellCheck={false}
                className={`${styles.bareInput} ${styles.mono}`}
              />
              <button type="button" className={styles.showBtn} onClick={() => setShow((v) => !v)}>
                {show ? t('common.hide') : t('common.show')}
              </button>
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor="cf-n" className={styles.label}>
              {t('vault.field.note')} <span className={styles.optional}>{t('vault.field.optional')}</span>
            </label>
            <input
              id="cf-n"
              type="text"
              value={f.note}
              onChange={(e) => set({ note: e.target.value })}
              placeholder={t('vault.placeholder.note')}
              autoComplete="off"
              className={styles.textInput}
            />
          </div>
          <div className={styles.secretRow}>
            <div className={styles.secretText}>
              <div className={styles.secretTitle}>{t('vault.secret')}</div>
              <div className={styles.secretHint}>
                {f.secret ? t('vault.secret.on') : t('vault.secret.off')}
              </div>
            </div>
            <Switch checked={f.secret} onChange={(v) => set({ secret: v })} label={t('vault.secret')} />
          </div>
          {err && <div role="alert" className={styles.formErr}>{err}</div>}
        </div>
        <div className={styles.dlgFoot}>
          <Button size="lg" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" size="lg" disabled={saving} style={{ padding: '0 22px' }}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Overlay>
  );
}

export function DeleteDialog({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: () => void }) {
  const t = useT();
  return (
    <Overlay titleId="dl-titulo" role="alertdialog" maxWidth={440} onClose={onCancel}>
      <div className={styles.delBox}>
        <h2 id="dl-titulo" className={styles.dlgTitle}>{t('vault.del.title')}</h2>
        <p className={styles.delText}>
          <span className={styles.delName}>{name}</span> {t('vault.del.text')}
        </p>
        <div className={styles.delFoot}>
          <Button size="lg" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="danger" size="lg" onClick={onConfirm} autoFocus>{t('vault.delete')}</Button>
        </div>
      </div>
    </Overlay>
  );
}
