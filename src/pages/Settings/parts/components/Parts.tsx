import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/atoms/Button';
import { ProgressBar } from '@/components/atoms/ProgressBar';
import { buildLog, type ComponentId, type Report } from '@/services/components';
import { useComponentsStore } from '@/stores/componentsStore';
import { copyText } from '@/utils/clipboard';
import { installInfo, type Mark } from './logic';
import styles from './Components.module.css';

const MARK: Record<Mark, { sym: string; cls: string; label: string }> = {
  ok: { sym: '✓', cls: styles.markOk, label: 'Funcionando' },
  rec: { sym: '○', cls: styles.markRec, label: 'Recomendado' },
  opt: { sym: '○', cls: styles.markOpt, label: 'Opcional' },
  warn: { sym: '⚠', cls: styles.markWarn, label: 'Com problema' },
  na: { sym: '—', cls: styles.markNa, label: 'Indisponível' },
};

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      <div className={styles.box}>{children}</div>
    </section>
  );
}

type RowProps = {
  mark?: Mark;
  title: string;
  detail?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
};

/** Uma linha: símbolo, nome, detalhe e ações. `children` vem logo abaixo (passos, progresso, erro). */
export function Row({ mark, title, detail, actions, children }: RowProps) {
  const m = mark ? MARK[mark] : null;
  return (
    <>
      <div className={styles.row}>
        <span className={`${styles.mark} ${m?.cls ?? ''}`} title={m?.label} aria-label={m?.label}>
          {m?.sym ?? ''}
        </span>
        <span className={styles.rowTitle}>{title}</span>
        <span className={styles.rowDetail}>{detail}</span>
        <span className={styles.rowActions}>{actions}</span>
      </div>
      {children}
    </>
  );
}

/** Embaixo da linha: confirmação antes de instalar, progresso e erro. */
export function JobStatus({ id, report }: { id: ComponentId; report: Report }) {
  const job = useComponentsStore((s) => s.jobs[id]);
  const error = useComponentsStore((s) => s.errors[id]);
  const asking = useComponentsStore((s) => s.confirmId === id);
  const ask = useComponentsStore((s) => s.ask);
  const install = useComponentsStore((s) => s.install);
  const [log, setLog] = useState<string | null>(null);

  if (asking) {
    return <InstallConfirm id={id} report={report} onCancel={() => ask(null)} onConfirm={() => void install(id)} />;
  }

  if (job) {
    return (
      <div className={styles.job} role="status">
        <ProgressBar value={job.percent} color="var(--accent)" label={`${job.stage} ${job.percent}%`} />
        <span>
          {job.stage} · {job.percent}%
          {id === 'vulkanSdk' && job.percent >= 80 ? ' · confirme a janela do Windows pedindo permissão' : ''}
        </span>
      </div>
    );
  }
  if (!error) return null;
  const showDetails = async () => {
    if (log !== null) return setLog(null);
    setLog(id === 'engine:vulkan' ? (await buildLog().catch(() => '')) || error : error);
  };
  return (
    <div className={styles.error} role="alert">
      <span>{error.split('\n')[0]}</span>
      <button type="button" className={styles.linkBtn} onClick={() => void showDetails()}>
        {log === null ? 'Ver detalhes' : 'Esconder detalhes'}
      </button>
      {log !== null && <pre className={styles.log}>{log}</pre>}
    </div>
  );
}

type InstallProps = {
  id: ComponentId;
  label?: string;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
};

/** Botão de instalar. Antes de instalar, `JobStatus` mostra tamanho, licença, origem e se pede administrador. */
export function InstallButton({ id, label = 'Instalar', disabled, variant = 'secondary' }: InstallProps) {
  const running = useComponentsStore((s) => Boolean(s.jobs[id]));
  const asking = useComponentsStore((s) => s.confirmId === id);
  const ask = useComponentsStore((s) => s.ask);
  return (
    <Button size="sm" variant={variant} disabled={disabled || running || asking} onClick={() => ask(id)}>
      {running && <span className={styles.spin} aria-hidden="true" />}
      {label}
    </Button>
  );
}

function InstallConfirm({ id, report, onCancel, onConfirm }: { id: ComponentId; report: Report; onCancel: () => void; onConfirm: () => void }) {
  const info = installInfo(id, report);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  return (
    <div ref={ref} className={styles.confirm} role="dialog" aria-label={`Instalar ${info.title}`}>
      <strong>{info.title}</strong>
      <dl>
        <dt>Tamanho</dt>
        <dd>{info.size}</dd>
        <dt>Licença</dt>
        <dd>{info.license}</dd>
        <dt>De onde vem</dt>
        <dd>{info.source}</dd>
        <dt>Administrador</dt>
        <dd>{info.admin ? 'Sim' : 'Não precisa'}</dd>
      </dl>
      {info.note && <span>{info.note}</span>}
      {info.admin && <span className={styles.adminNote}>Vai aparecer a janela do Windows pedindo permissão.</span>}
      <div className={styles.confirmActions}>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button size="sm" variant="primary" onClick={onConfirm}>Confirmar e instalar</Button>
      </div>
    </div>
  );
}

/** Menu "⋯" com "Remover", mostrando quanto espaço libera. */
export function RemoveMenu({ id, bytesLabel, onRemoved }: { id: ComponentId; bytesLabel: string; onRemoved: (freed: number) => void }) {
  const [open, setOpen] = useState(false);
  const remove = useComponentsStore((s) => s.remove);
  const running = useComponentsStore((s) => Boolean(s.jobs[id]));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className={styles.menuWrap} ref={ref}>
      <button type="button" className={styles.dots} aria-label="Mais opções" aria-expanded={open} disabled={running} onClick={() => setOpen((v) => !v)}>
        ⋯
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={async () => {
              setOpen(false);
              const freed = await remove(id);
              if (freed !== null) onRemoved(freed);
            }}
          >
            Remover · libera {bytesLabel}
          </button>
        </div>
      )}
    </div>
  );
}

/** Comando para copiar (Linux, quando precisa de sudo). */
export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={styles.cmd}>
      <code>{command}</code>
      <Button
        size="sm"
        onClick={async () => {
          setCopied(await copyText(command));
          window.setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? 'Copiado' : 'Copiar'}
      </Button>
    </div>
  );
}

/** Seletor curto (ex.: modelo, aceleração). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className={styles.seg} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          className={`${styles.segBtn} ${o.id === value ? styles.segOn : ''}`}
          onClick={() => o.id !== value && onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
