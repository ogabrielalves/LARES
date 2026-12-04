import { Icon } from '@/components/atoms/Icon';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useUiStore } from '@/stores/uiStore';
import type { Agent } from '@/types/agent';
import styles from './AgentChat.module.css';

/**
 * Aviso em cima da caixa de mensagem quando o Cofre não carregou nesta sessão (o agente fica sem
 * as ferramentas e sem listar os itens). Mostra o motivo e o botão "Tentar de novo".
 */
export function VaultBanner({ agent }: { agent: Agent }) {
  const { retryVault } = useAgentActions();
  const openModal = useUiStore((s) => s.openModal);
  const { state, detail } = agent.vault;
  // "Carregando" sem motivo é a partida normal: só aparece quando é uma nova tentativa.
  const retrying = state === 'pending' && !!detail;
  if (!agent.alive || (state !== 'failed' && !retrying)) return null;

  return (
    <div className={`${styles.vaultBanner} ${retrying ? styles.vaultTrying : ''}`} role={retrying ? 'status' : 'alert'}>
      <span className={styles.vaultIcon} aria-hidden="true">
        {retrying ? <span className={styles.vaultSpin} /> : <Icon name="safe" size={18} />}
      </span>
      <div className={styles.vaultText}>
        <div className={styles.vaultTitle}>{retrying ? 'Carregando o Cofre…' : 'O Cofre não carregou nesta conversa'}</div>
        <div className={styles.vaultHint}>
          {retrying
            ? detail
            : `${detail ? `${detail} ` : ''}${agent.config.name} fica sem as senhas e variáveis do Cofre até carregar.`}
        </div>
      </div>
      {!retrying && (
        <button type="button" className={styles.vaultBtn} onClick={() => openModal({ name: 'settings', tab: 'logs' })}>
          <Icon name="terminal" size={15} />
          Ver logs
        </button>
      )}
      {!retrying && (
        <button type="button" className={styles.vaultBtn} onClick={() => void retryVault(agent.id)}>
          <Icon name="replay" size={15} />
          Tentar de novo
        </button>
      )}
    </div>
  );
}
