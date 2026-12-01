import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { EngineIcon } from '@/components/atoms/EngineIcon';
import { checkClaude, openComponentLink, type ClaudeCheck } from '@/services/components';
import styles from '../SettingsPage.module.css';

export function ClaudeIntegration() {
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
  if (checking) status = 'Verificando instalação e login…';
  else if (failed) status = 'Não consegui verificar o Claude Code.';
  else if (!check?.path) status = 'Claude Code não encontrado.';
  else if (!check.version) status = 'Encontrei o Claude Code, mas ele não abriu.';
  else if (connected) status = 'Conectado.';
  else if (check.loggedIn === false) status = `v${check.version} · rode claude login no terminal.`;
  else status = `v${check.version} · ${check.loggedIn ? 'login feito' : 'login não confirmado'}.`;

  return (
    <section className={styles.intCard} aria-label="Claude Code">
      <div className={styles.intToggle}>
        <span className={styles.intIcon}><EngineIcon engine="claude" size={24} /></span>
        <div className={styles.intText}>
          <strong>Claude Code</strong>
          <span className={styles.sub}>Executa os agentes Claude e DeepSeek.</span>
        </div>
      </div>
      <div className={styles.intPanel}>
        <span className={styles.statusRow} role="status">{status}</span>
        {check?.path && !connected && <code className={styles.intPath}>{check.path}</code>}
        {!checking && !connected && (
          <div className={styles.intActions}>
            <Button size="sm" onClick={() => void refresh()}>Verificar de novo</Button>
            <Button size="sm" onClick={() => void openComponentLink('claude').catch(() => undefined)}>Como instalar</Button>
          </div>
        )}
      </div>
    </section>
  );
}
