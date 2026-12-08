import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useAgentsStore } from '@/stores/agentsStore';
import { useUiStore } from '@/stores/uiStore';
import { folderName } from '@/utils/labels';
import styles from './DeleteAgentDialog.module.css';

export function DeleteAgentDialog({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const closeModal = useUiStore((s) => s.closeModal);
  const { remove } = useAgentActions();

  if (!agent) return null;
  const { name, color, accessory, projectPath } = agent.config;

  return (
    <ModalLayout titleId="apagar-titulo" maxWidth={460} role="alertdialog" onClose={closeModal}>
      <div className={styles.box}>
        <div className={styles.bot}>
          <Bot color={color} accessory={accessory} size={120} label={name} />
        </div>
        <h1 id="apagar-titulo" className={styles.title}>Apagar o {name}?</h1>
        <p className={styles.desc}>
          Ele vai parar o que está fazendo em <span className={styles.mono}>{folderName(projectPath)}</span> e sair da lista de agentes. A conversa será perdida.
        </p>
        <div className={styles.actions}>
          <Button size="lg" style={{ flex: 1 }} onClick={closeModal} autoFocus>
            Cancelar
          </Button>
          <Button
            variant="danger"
            size="lg"
            style={{ flex: 1 }}
            icon={<Icon name="trash" size={16} />}
            onClick={() => {
              closeModal();
              void remove(id);
            }}
          >
            Apagar agente
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
