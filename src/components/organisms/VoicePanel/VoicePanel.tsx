import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Icon } from '@/components/atoms/Icon';
import { Switch } from '@/components/atoms/Switch';
import { stopSpeech } from '@/services/speaker';
import { voiceKeyReady } from '@/services/voice';
import { useAgentsStore } from '@/stores/agentsStore';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import styles from './VoicePanel.module.css';

/** Liga/desliga a resposta por voz de um Claude. A voz e a chave ficam em Configurações. */
export function VoicePanel({ agentId }: { agentId: string }) {
  const agent = useAgentsStore((s) => s.agents[agentId]);
  const setVoice = useAgentsStore((s) => s.setVoice);
  const openModal = useUiStore((s) => s.openModal);
  const modal = useUiStore((s) => s.modal);
  const speaking = useSpeechStore((s) => s.speakingId === agentId);
  const error = useSpeechStore((s) => s.errors[agentId] ?? '');
  const [hasKey, setHasKey] = useState<boolean | null>(null);

  // Confere a chave de novo sempre que a janela de Configurações fecha.
  useEffect(() => {
    if (modal?.name === 'settings') return;
    void voiceKeyReady().then(setHasKey).catch(() => setHasKey(false));
  }, [modal]);

  if (!agent) return null;
  const { enabled } = agent.voice;

  const toggle = (v: boolean) => {
    setVoice(agentId, { enabled: v });
    if (!v) stopSpeech(agentId);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <Icon name="volume" size={18} />
        <div className={styles.text}>
          <div className={styles.title}>Responder por voz</div>
          <div className={styles.hint}>{enabled ? 'Ele fala as respostas em voz alta' : 'As respostas aparecem só em texto'}</div>
        </div>
        <Switch checked={enabled} onChange={toggle} label="Responder por voz" />
      </div>
      {enabled && hasKey === false && (
        <div className={styles.keyForm}>
          <span className={styles.note}>Falta a chave do Fish Audio para o Claude falar.</span>
          <Button size="sm" variant="primary" onClick={() => openModal({ name: 'settings' })} icon={<Icon name="gear" size={14} />}>
            Abrir configurações
          </Button>
        </div>
      )}
      {speaking && (
        <Button size="sm" onClick={() => stopSpeech()} icon={<Icon name="close" size={14} />}>Parar de falar</Button>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
