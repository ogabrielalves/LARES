import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { checkClaude, openComponentLink, type ClaudeCheck } from '@/services/components';
import styles from '../SettingsPage.module.css';
import { useT } from '@/i18n';

export function ClaudeIntegration() {
  const t = useT();
  const [check, setCheck] = useState<ClaudeCheck | null>(null);
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    setChecking(true);
    setFailed(false);
    try {
      setCheck(await checkClaude());
    } catch {
      setCheck(null);
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const connected = !!check?.path && !!check.version && check.loggedIn === true;

  let status = '';
  if (checking) status = t('int.claude.checking');
  else if (failed) status = t('int.claude.failed');
  else if (!check?.path) status = t('int.claude.notFound');
  else if (!check.version) status = t('int.claude.noOpen');
  else if (connected) status = t('int.connected');
  else if (check.loggedIn === false) status = t('int.claude.login', { version: check.version });
  else status = t(check.loggedIn ? 'int.claude.loggedIn' : 'int.claude.loginUnknown', { version: check.version });

  return (
    <section className={styles.intCard} aria-label="Claude Code">
      <div className={styles.intToggle}>
        <span className={styles.intIcon}><EngineIcon engine="claude" size={24} /></span>
        <div className={styles.intText}>
          <strong>Claude Code</strong>
          <span className={styles.sub}>{t('int.claude.desc')}</span>
        </div>
      </div>
      <div className={styles.intPanel}>
        <span className={styles.statusRow} role="status">{status}</span>
        {check?.path && !connected && <code className={styles.intPath}>{check.path}</code>}
        {!checking && !connected && (
          <div className={styles.intActions}>
            <Button size="sm" onClick={() => void refresh()}>{t('int.claude.recheck')}</Button>
            <Button size="sm" onClick={() => void openComponentLink('claude').catch(() => undefined)}>{t('int.claude.howInstall')}</Button>
          </div>
        )}
      </div>
    </section>
  );
}
