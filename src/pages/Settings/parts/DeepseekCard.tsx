import { Button } from '@/components/atoms/Button';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import type { KeyStatus } from './IntegrationsTab';
import styles from '../SettingsPage.module.css';

type DeepseekCardProps = {
  keyValue: string;
  show: boolean;
  hasSavedKey: boolean;
  status: KeyStatus;
  /** Saldo já formatado (ex.: "US$ 4,87"), quando a chave salva funciona. */
  balance: string | null;
  onKey: (v: string) => void;
  onToggleShow: () => void;
  onTest: () => void;
  onSite: () => void;
};

/** DeepSeek: a chave da API que os agentes DeepSeek usam (pelo Claude Code). */
export function DeepseekCard({ keyValue, show, hasSavedKey, status, balance, onKey, onToggleShow, onTest, onSite }: DeepseekCardProps) {
  const badge =
    status.kind === 'ok'
      ? { text: 'Conectado', cls: styles.badgeOk }
      : hasSavedKey
        ? { text: 'Chave salva', cls: styles.badgeNeutral }
        : { text: 'Não conectado', cls: styles.badgeWarn };
  const border = status.kind === 'ok' ? 'var(--ok)' : status.kind === 'err' ? 'var(--danger)' : 'var(--border)';
  const color = status.kind === 'ok' ? 'var(--ok)' : status.kind === 'err' ? 'var(--danger)' : 'var(--muted)';
  const text =
    status.kind === 'idle'
      ? hasSavedKey
        ? `Há uma chave salva neste computador${balance ? ` · saldo ${balance}` : ''}. Cole outra para trocar.`
        : 'A chave fica salva neste computador e só vai para os agentes DeepSeek.'
      : status.text;

  return (
    <div className={styles.integration}>
      <div className={styles.intHead}>
        <span className={styles.intIcon} aria-hidden="true"><EngineIcon engine="deepseek" size={20} /></span>
        <div className={styles.intText}>
          <div className={styles.prefTitle}>DeepSeek</div>
          <div className={styles.prefHint}>Os agentes DeepSeek rodam no Claude Code usando esta chave (V4 Flash e V4 Pro).</div>
        </div>
        <span className={`${styles.badge} ${badge.cls}`}>
          <span className={styles.badgeDot} aria-hidden="true" />
          {badge.text}
        </span>
      </div>
      <label htmlFor="dskey" className={styles.keyLabel}>Chave da API</label>
      <div className={styles.keyRow}>
        <div className={styles.keyBox} style={{ borderColor: border }}>
          <input
            id="dskey"
            type={show ? 'text' : 'password'}
            value={keyValue}
            onChange={(e) => onKey(e.target.value)}
            placeholder={hasSavedKey ? 'Chave salva (cole outra para trocar)' : 'Cole sua chave aqui'}
            autoComplete="off"
            spellCheck={false}
            className={styles.input}
          />
          <IconButton label={show ? 'Esconder chave' : 'Mostrar chave'} tone="muted" size={38} onClick={onToggleShow}>
            <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
          </IconButton>
        </div>
        <Button size="lg" className={styles.testKey} onClick={onTest}>
          {status.kind === 'testing' && <span className={styles.spin} aria-hidden="true" />}
          Testar conexão
        </Button>
      </div>
      <div className={styles.statusRow}>
        <span role="status" className="selectable" style={{ color, fontWeight: 500 }}>{text}</span>
        <button type="button" className={styles.link} onClick={onSite}>Onde pego minha chave?</button>
      </div>
    </div>
  );
}
