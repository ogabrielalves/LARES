import type { Agent } from '@/types/agent';
import styles from '../ClaudeSettingsPage.module.css';

const num = (n: number) => n.toLocaleString('pt-BR');
const usd = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 4 : 2 });

/** Seção Uso: quanto este agente já consumiu (desde que foi criado ou limpo). */
export function UsageTab({ agent }: { agent: Agent }) {
  const isClaude = (agent.config.engine ?? 'claude') === 'claude';
  const sent = agent.items.filter((it) => it.kind === 'user').length;
  const replies = agent.items.filter((it) => it.kind === 'assistant').length;
  const ctx = agent.contextWindow ? `${Math.round((agent.contextUsed / agent.contextWindow) * 100)}%` : '—';
  const cards = [
    { k: 'Tokens usados', v: num(agent.totalTokens) },
    { k: isClaude ? 'Custo estimado' : 'Custo', v: usd(agent.costUsd ?? 0) },
    { k: 'Mensagens suas', v: num(sent) },
    { k: 'Respostas', v: num(replies) },
    { k: 'Contexto ocupado', v: ctx },
  ];
  return (
    <div className={styles.panel}>
      <p className={styles.note}>Quanto {agent.config.name} já consumiu nesta conversa.</p>
      <div className={styles.usoGrid}>
        {cards.map((c) => (
          <div key={c.k} className={styles.usoCard}>
            <div className={styles.usoK}>{c.k}</div>
            <div className={styles.usoV}>{c.v}</div>
          </div>
        ))}
      </div>
      {isClaude && <p className={styles.ctxNote}>Na assinatura do Claude o custo é só uma estimativa: o que conta é a cota, na tela Uso.</p>}
    </div>
  );
}
