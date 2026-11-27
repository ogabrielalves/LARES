import { AgentChat } from '@/components/organisms/AgentChat';
import { ScreenControlBanner } from '@/components/organisms/ScreenControlBanner';
import { useUiStore } from '@/stores/uiStore';
import styles from './ConversationPage.module.css';

/** Conversa com um agente em tela cheia (sem a lista de agentes ao lado). */
export function ConversationPage({ id }: { id: string }) {
  const openAgents = useUiStore((s) => s.openAgents);
  return (
    <div className={styles.window}>
      <ScreenControlBanner />
      <AgentChat key={id} id={id} solo onBack={() => openAgents(id)} />
    </div>
  );
}
