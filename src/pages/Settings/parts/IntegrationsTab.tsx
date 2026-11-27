import type { ReactNode } from 'react';
import { Button } from '@/components/atoms/Button';
import { FishAudioIcon } from '@/components/atoms/EngineIcon';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { openFishSite } from '@/services/voice';
import styles from '../SettingsPage.module.css';

export type KeyStatus = { kind: 'idle' | 'testing' | 'ok' | 'err'; text: string };

type IntegrationsTabProps = {
  keyValue: string;
  show: boolean;
  hasSavedKey: boolean;
  status: KeyStatus;
  onKey: (v: string) => void;
  onToggleShow: () => void;
  onTest: () => void;
  /** Outros serviços (ex.: OpenCode), mostrados depois do Fish Audio. */
  children?: ReactNode;
};

/** Serviços externos: Fish Audio (voz) e, abaixo, os outros. */
export function IntegrationsTab({ keyValue, show, hasSavedKey, status, onKey, onToggleShow, onTest, children }: IntegrationsTabProps) {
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
        ? 'Há uma chave salva neste computador. Cole outra para trocar.'
        : 'A chave fica salva neste computador.'
      : status.text;

  return (
    <section className={styles.section} aria-labelledby="sec-api">
      <div>
        <h2 id="sec-api" className={styles.h2}>Integrações</h2>
        <p className={styles.sub}>Serviços externos que o app usa.</p>
      </div>
      <div className={styles.integration}>
        <div className={styles.intHead}>
          <span className={styles.intIcon} aria-hidden="true"><FishAudioIcon size={22} /></span>
          <div className={styles.intText}>
            <div className={styles.prefTitle}>Fish Audio</div>
            <div className={styles.prefHint}>Gera as vozes dos agentes.</div>
          </div>
          <span className={`${styles.badge} ${badge.cls}`}>
            <span className={styles.badgeDot} aria-hidden="true" />
            {badge.text}
          </span>
        </div>
        <label htmlFor="fishkey" className={styles.keyLabel}>Chave da API</label>
        <div className={styles.keyRow}>
          <div className={styles.keyBox} style={{ borderColor: border }}>
            <input
              id="fishkey"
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
          <span role="status" style={{ color, fontWeight: 500 }}>{text}</span>
          <button type="button" className={styles.link} onClick={() => void openFishSite().catch(() => undefined)}>
            Onde pego minha chave?
          </button>
        </div>
      </div>
      {children}
    </section>
  );
}
