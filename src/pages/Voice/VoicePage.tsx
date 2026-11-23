import { useState } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { ThinkingDots } from '@/components/atoms/ThinkingDots';
import { DictationBar } from '@/components/molecules/DictationBar';
import { Waveform } from '@/components/molecules/Waveform';
import { Bot } from '@/components/organisms/Bot';
import { ModalLayout } from '@/components/templates/ModalLayout';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useDictation } from '@/hooks/useDictation';
import { replaySpeech, stopSpeech } from '@/services/speaker';
import { useAgentsStore } from '@/stores/agentsStore';
import { voiceFor } from '@/stores/settingsStore';
import { useSpeechStore } from '@/stores/speechStore';
import { useUiStore } from '@/stores/uiStore';
import { folderName, plainText } from '@/utils/labels';
import styles from './VoicePage.module.css';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Janela "Conversa por voz": abre quando o Claude vai falar e deixa você responder falando. */
export function VoicePage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const closeModal = useUiStore((s) => s.closeModal);
  const speaking = useSpeechStore((s) => s.speakingId === id);
  const spoken = useSpeechStore((s) => s.caption);
  const replayable = useSpeechStore((s) => !!s.replayable[id]);
  const { sendTo } = useAgentActions();
  const [heard, setHeard] = useState('');
  const dictation = useDictation((text) => {
    setHeard(text);
    void sendTo([id], text);
  });

  if (!agent) return null;
  const { config, status } = agent;
  const userTalking = dictation.status === 'recording';
  const transcribing = dictation.status === 'transcribing';
  const working = status === 'thinking' || status === 'runningTool';
  const name = config.name;

  let who = `${name} · pronto`;
  let caption = plainText(agent.lastText).slice(0, 220) || 'Tudo pronto. Quer pedir mais alguma coisa?';
  let hint = 'Toque no microfone para responder falando.';
  if (userTalking) {
    who = 'Você está falando';
    caption = `Gravando ${clock(dictation.seconds)}…`;
    hint = 'Toque no microfone de novo quando terminar.';
  } else if (transcribing) {
    who = 'Você';
    caption = 'Transcrevendo o que você disse…';
  } else if (speaking) {
    who = `${name} está falando`;
    caption = `“${spoken}”`;
  } else if (working) {
    who = `${name} está trabalhando`;
    caption = heard ? `“${heard}”` : 'Pensando…';
    hint = 'Você pode tocar no microfone para falar a qualquer momento.';
  }

  // Só quando o Claude está parado: o áudio guardado é da última resposta dele.
  const canReplay = replayable && !speaking && !working && !userTalking && !transcribing;
  const hue = userTalking || transcribing ? 'azul' : config.color;
  const mood = speaking ? 'speaking' : working ? 'thinking' : 'idle';

  const toggleMic = () => {
    if (speaking) stopSpeech(id);
    void dictation.toggle();
  };
  const end = () => {
    dictation.cancel();
    stopSpeech();
    closeModal();
  };

  return (
    <ModalLayout titleId="voz-titulo" maxWidth={540} radius={28} onClose={closeModal}>
      <div className={styles.top}>
        <span className={styles.live} aria-hidden="true" />
        <h1 id="voz-titulo" className={styles.title}>{name} · voz</h1>
        <span className={styles.project}>{folderName(config.projectPath)}</span>
        <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal} style={{ marginLeft: 'auto' }}>
          <Icon name="close" size={18} />
        </IconButton>
      </div>

      <div className={styles.stage} data-hue={hue}>
        <div className={styles.orb}>
          <span className={`${styles.ring} ${speaking || userTalking ? styles.ringOn : ''}`} aria-hidden="true" />
          <span className={`${styles.ring} ${speaking || userTalking ? styles.ringOn : ''}`} style={{ animationDelay: '0.8s' }} aria-hidden="true" />
          <span className={`${styles.ring} ${speaking || userTalking ? styles.ringOn : ''}`} style={{ animationDelay: '1.6s' }} aria-hidden="true" />
          <span className={styles.glow} aria-hidden="true" />
          <div className={styles.bot}>
            <Bot color={config.color} accessory={config.accessory} size={170} bob mood={mood} label={`${name}, boneco ${config.color}`} />
          </div>
        </div>
        <Waveform color="var(--a-dot)" active={speaking || userTalking} />
        <div className={styles.text}>
          <div className={styles.who}>{who}</div>
          <p className={`${styles.caption} selectable`}>{caption}</p>
          {(working || transcribing) && !speaking && <ThinkingDots />}
          {canReplay && (
            <button type="button" className={styles.replay} onClick={() => replaySpeech(id, voiceFor(agent.voice.voiceId))}>
              <Icon name="volume" size={16} />
              Ouvir de novo
            </button>
          )}
        </div>
      </div>

      <div className={styles.controls}>
        <IconButton label="Digitar em vez de falar" size={52} bordered onClick={closeModal} className={styles.round}>
          <Icon name="keyboard" size={22} />
        </IconButton>
        <button
          type="button"
          className={`${styles.mic} ${userTalking ? styles.micOn : ''}`}
          aria-pressed={userTalking}
          aria-label={userTalking ? 'Parar de falar' : 'Falar com o Claude'}
          disabled={transcribing || dictation.status === 'installing'}
          onClick={toggleMic}
        >
          <Icon name="mic" size={30} />
        </button>
        <button type="button" className={styles.end} aria-label="Encerrar conversa por voz" title="Encerrar conversa por voz" onClick={end}>
          <Icon name="close" size={22} />
        </button>
      </div>
      <div className={styles.foot}>
        <p className={styles.hint}>{hint}</p>
        <DictationBar
          status={dictation.status === 'recording' || dictation.status === 'transcribing' ? 'idle' : dictation.status}
          seconds={dictation.seconds}
          progress={dictation.progress}
          error={dictation.error}
          onInstall={() => void dictation.install()}
          onCancel={dictation.cancel}
        />
      </div>
    </ModalLayout>
  );
}
