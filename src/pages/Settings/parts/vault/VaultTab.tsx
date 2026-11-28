import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { errorMessage } from '@/services/agents';
import { vaultDelete, vaultList, vaultValue, type VaultItem } from '@/services/vault';
import { copyText } from '@/utils/clipboard';
import { DeleteDialog, ItemDialog, type ItemForm } from './VaultDialogs';
import base from '../../SettingsPage.module.css';
import styles from './Vault.module.css';

const DOTS = '•';

/** Cofre: senhas, chaves e variáveis. Salva na hora (não depende do botão Salvar das configurações). */
export function VaultTab() {
  const [items, setItems] = useState<VaultItem[]>([]);
  const [loadErr, setLoadErr] = useState('');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState<number | null>(null);
  const [menuId, setMenuId] = useState<number | null>(null);
  const [form, setForm] = useState<ItemForm | null>(null);
  const [confirmDel, setConfirmDel] = useState<VaultItem | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const reload = () =>
    vaultList()
      .then((list) => {
        setItems(list);
        setLoadErr('');
      })
      .catch((e) => setLoadErr(errorMessage(e)));

  useEffect(() => {
    void reload();
    // Os agentes também guardam itens (servidor "claudios"): recarrega ao voltar para a janela e a cada pouco.
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, 4000);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(poll);
    };
  }, []);

  // Fecha o menu "..." ao clicar fora dele.
  useEffect(() => {
    if (menuId === null) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-vault-menu]')) setMenuId(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuId]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => !q || it.name.toLowerCase().includes(q) || it.note.toLowerCase().includes(q));
  }, [items, query]);

  const copy = async (it: VaultItem) => {
    try {
      const value = it.value ?? (await vaultValue(it.id));
      if (!(await copyText(value))) return;
      setCopied(it.id);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied((c) => (c === it.id ? null : c)), 1600);
    } catch (e) {
      setLoadErr(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!confirmDel) return;
    try {
      await vaultDelete(confirmDel.id);
      setConfirmDel(null);
      await reload();
    } catch (e) {
      setLoadErr(errorMessage(e));
      setConfirmDel(null);
    }
  };

  const openNew = () => {
    setMenuId(null);
    setForm({ id: null, name: '', value: '', note: '', secret: true });
  };

  return (
    <section className={base.section} aria-labelledby="sec-cofre">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="sec-cofre" className={base.h2}>Cofre</h2>
          <p className={base.sub}>
            Senhas, segredos e variáveis que os agentes podem usar. Ficam salvos só neste computador.
          </p>
        </div>
        <Button variant="primary" size="md" icon={<Icon name="plus" size={14} strokeWidth={2.5} />} onClick={openNew}>
          Novo item
        </Button>
      </div>

      <div className={styles.search}>
        <Icon name="search" size={16} />
        <input
          type="search"
          aria-label="Buscar no cofre"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nome ou nota"
          autoComplete="off"
          className={styles.searchInput}
        />
        <span className={styles.count}>{items.length === 1 ? '1 item' : `${items.length} itens`}</span>
      </div>

      {loadErr && <div role="alert" className={base.error}>{loadErr}</div>}

      {rows.length > 0 ? (
        <div role="table" aria-label="Itens do cofre" className={styles.table}>
          <div role="row" className={`${styles.row} ${styles.headRow}`}>
            <span role="columnheader">Nome</span>
            <span role="columnheader">Valor</span>
            <span role="columnheader" className={styles.actionsHead}>Ações</span>
          </div>
          {rows.map((it) => {
            const isShown = !it.secret && !!shown[it.id];
            const isCopied = copied === it.id;
            const value = it.secret
              ? DOTS.repeat(12)
              : isShown
                ? it.value ?? ''
                : DOTS.repeat(Math.min(Math.max((it.value ?? '').length, 8), 16));
            return (
              <div role="row" key={it.id} className={styles.row}>
                <div role="cell" className={styles.nameCell}>
                  <span aria-hidden="true" className={styles.kind}>
                    <Icon name={it.secret ? 'lock' : 'braces'} size={16} />
                  </span>
                  <div className={styles.nameText}>
                    <div className={styles.name} title={it.name}>{it.name}</div>
                    {it.note && <div className={styles.note} title={it.note}>{it.note}</div>}
                  </div>
                </div>
                <div role="cell" className={styles.valueCell}>
                  <span className={styles.value} title={isShown ? value : undefined}>{value}</span>
                  {it.secret ? (
                    <span className={styles.onlyCopy}>Só copiar</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.toggle}
                      onClick={() => setShown((s) => ({ ...s, [it.id]: !s[it.id] }))}
                    >
                      {isShown ? 'Esconder' : 'Mostrar'}
                    </button>
                  )}
                </div>
                <div role="cell" className={styles.actions} data-vault-menu>
                  <button
                    type="button"
                    className={`${styles.copy} ${isCopied ? styles.copied : ''}`}
                    aria-label={isCopied ? `Valor de ${it.name} copiado` : `Copiar valor de ${it.name}`}
                    onClick={() => void copy(it)}
                  >
                    <Icon name={isCopied ? 'check' : 'copy'} size={14} strokeWidth={isCopied ? 3 : 2} />
                    {isCopied ? 'Copiado' : 'Copiar'}
                  </button>
                  <button
                    type="button"
                    className={styles.more}
                    aria-haspopup="menu"
                    aria-expanded={menuId === it.id}
                    aria-label={`Mais ações de ${it.name}`}
                    onClick={() => setMenuId((m) => (m === it.id ? null : it.id))}
                  >
                    <Icon name="more" size={18} strokeWidth={3.4} />
                  </button>
                  {menuId === it.id && (
                    <div role="menu" aria-label={`Ações de ${it.name}`} className={styles.menu}>
                      <button
                        type="button"
                        role="menuitem"
                        className={styles.menuItem}
                        onClick={() => {
                          setMenuId(null);
                          setForm({ id: it.id, name: it.name, value: it.value ?? '', note: it.note, secret: it.secret, keepValue: it.secret });
                        }}
                      >
                        <Icon name="pencil" size={16} />
                        Editar
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className={`${styles.menuItem} ${styles.menuDanger}`}
                        onClick={() => {
                          setMenuId(null);
                          setConfirmDel(it);
                        }}
                      >
                        <Icon name="trash" size={16} />
                        Apagar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className={styles.empty}>
          {items.length === 0
            ? 'O cofre está vazio. Toque em Novo item para guardar a primeira chave.'
            : 'Nada encontrado para essa busca.'}
        </div>
      )}

      <p className={styles.hint}>
        Itens com nome no formato de variável (ex.: <code>DATABASE_URL</code>) viram variáveis de ambiente dos Claudes
        criados depois de salvar. Quando você passa uma senha ou chave no chat, o Claude guarda aqui sozinho. Os valores
        ficam cifrados na sua conta do Windows, só neste computador.
      </p>

      {form && (
        <ItemDialog
          initial={form}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void reload();
          }}
        />
      )}
      {confirmDel && <DeleteDialog name={confirmDel.name} onCancel={() => setConfirmDel(null)} onConfirm={() => void remove()} />}
    </section>
  );
}
