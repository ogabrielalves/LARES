import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { cuaInstall, cuaStatus, type CuaStatus } from '@/services/computer';
import styles from './ScreenControlBanner.module.css';

type Phase = 'checking' | 'missing' | 'installing' | 'done' | 'error' | 'hidden';

const errorText = (e: unknown) =>
  typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);

/** Aviso no topo do quadro quando o cua-driver (controle de tela) não está instalado. */
export function ScreenControlBanner() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [status, setStatus] = useState<CuaStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    cuaStatus()
      .then((s) => {
        setStatus(s);
        setPhase(s.installed ? 'hidden' : 'missing');
      })
      .catch(() => setPhase('hidden'));
  }, []);

  const install = async () => {
    setPhase('installing');
    setError('');
    try {
      const s = await cuaInstall();
      setStatus(s);
      setPhase('done');
    } catch (e) {
      setError(errorText(e));
      setPhase('error');
    }
  };

  if (phase === 'checking' || phase === 'hidden') return null;

  if (phase === 'done') {
    return (
      <div className={`${styles.banner} ${styles.ok}`} role="status">
        <span className={styles.icon} aria-hidden="true"><Icon name="check" size={18} /></span>
        <div className={styles.text}>
          <div className={styles.title}>Controle de tela instalado{status?.version ? ` (cua-driver ${status.version})` : ''}</div>
          <div className={styles.hint}>Os Claudes criados a partir de agora já podem abrir programas, clicar e digitar.</div>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setPhase('hidden')}>Fechar</Button>
      </div>
    );
  }

  const canInstall = status?.canInstall ?? false;
  const fallback =
    status?.platform === 'windows'
      ? 'Sem ele, os Claudes usam um controle mais simples, que mexe no seu mouse.'
      : 'Sem ele, os Claudes não conseguem mexer na tela neste sistema.';

  return (
    <div className={`${styles.banner} ${phase === 'error' ? styles.err : ''}`} role="region" aria-label="Controle de tela">
      <span className={styles.icon} aria-hidden="true">
        {phase === 'installing' ? <span className={styles.spin} /> : <Icon name={phase === 'error' ? 'alert' : 'sparkles'} size={18} />}
      </span>
      <div className={styles.text}>
        {phase === 'installing' ? (
          <>
            <div className={styles.title}>Instalando o cua-driver…</div>
            <div className={styles.hint}>Isso pode levar um ou dois minutos. Pode continuar usando o app.</div>
          </>
        ) : phase === 'error' ? (
          <>
            <div className={styles.title}>Não deu para instalar o controle de tela</div>
            <pre className={`${styles.detail} selectable`}>{error}</pre>
          </>
        ) : (
          <>
            <div className={styles.title}>Você ainda não tem o controle de tela instalado</div>
            <div className={styles.hint}>
              Para os Claudes abrirem programas, clicarem e digitarem nas janelas, instale o cua-driver (gratuito e de código
              aberto). {fallback}
            </div>
          </>
        )}
      </div>
      {phase !== 'installing' && (
        <div className={styles.actions}>
          <Button size="sm" variant="ghost" onClick={() => setPhase('hidden')}>Agora não</Button>
          {canInstall && (
            <Button size="sm" variant="primary" onClick={() => void install()}>
              {phase === 'error' ? 'Tentar de novo' : 'Instalar'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
