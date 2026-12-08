import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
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
import { frameHeight, frameWidth, windowGap } from '@/utils/roundedWindow';
import styles from './VoicePage.module.css';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const MINI_BARS = [6, 11, 8, 13, 7, 12, 9];

/** Janela "Conversa por voz": abre quando o Claude vai falar e deixa você responder falando. Pode ficar minimizada. */
export function VoicePage({ id }: { id: string }) {
  const agent = useAgentsStore((s) => s.agents[id]);
  const closeModal = useUiStore((s) => s.closeModal);
  const speaking = useSpeechStore((s) => s.speakingId === id);
  const spoken = useSpeechStore((s) => s.caption);
  const replayable = useSpeechStore((s) => !!s.replayable[id]);
  const { sendTo } = useAgentActions();
  const [heard, setHeard] = useState('');
  const [mini, setMini] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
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
  let miniStatus = 'Pronto';
  if (userTalking) {
    who = 'Você está falando';
    caption = `Gravando ${clock(dictation.seconds)}…`;
    hint = 'Toque no microfone de novo quando terminar.';
    miniStatus = 'Você está falando';
  } else if (transcribing) {
    who = 'Você';
    caption = 'Transcrevendo o que você disse…';
    miniStatus = 'Transcrevendo…';
  } else if (speaking) {
    who = `${name} está falando`;
    caption = `“${spoken}”`;
    miniStatus = 'Falando com você';
  } else if (working) {
    who = `${name} está trabalhando`;
    caption = heard ? `“${heard}”` : 'Pensando…';
    hint = 'Você pode tocar no microfone para falar a qualquer momento.';
    miniStatus = 'Trabalhando…';
  }

  // O áudio guardado é da última resposta; repetir só faz sentido com o Claude parado.
  const canReplay = replayable && !speaking && !working && !userTalking && !transcribing;
  const live = speaking || userTalking;
  const hue = userTalking || transcribing ? 'azul' : config.color;
  const mood = speaking ? 'speaking' : working ? 'thinking' : 'idle';

  const toggleMic = () => {
    if (speaking) stopSpeech(id);
    void dictation.toggle();
  };
  const replay = () => replaySpeech(id, voiceFor(agent.voice.voiceId));
  const end = () => {
    dictation.cancel();
    stopSpeech();
    closeModal();
  };

  const replayButton = (size: number, iconSize: number) => (
    <IconButton
      label="Repetir a última fala do Claude"
      size={size}
      bordered
      disabled={!canReplay}
      onClick={replay}
      className={`${styles.round} ${speaking ? styles.replayOn : ''}`}
    >
      <Icon name="replay" size={iconSize} />
    </IconButton>
  );
  // Arrastar a pílula minimizada por qualquer área que não seja botão, para qualquer canto da tela.
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(Math.max(0, e.clientX - drag.current.dx - windowGap()), frameWidth() - r.width);
    const y = Math.min(Math.max(0, e.clientY - drag.current.dy - windowGap()), frameHeight() - r.height);
    setPos({ x, y });
  };
  const endDrag = () => {
    drag.current = null;
  };
  const micDisabled = transcribing || dictation.status === 'installing';
  const micLabel = userTalking ? 'Parar de falar' : 'Falar com o Claude';

  if (mini) {
    return (
      <div
        className={styles.mini}
        data-hue={hue}
        role="region"
        aria-label="Conversa por voz minimizada. Arraste para mover."
        style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className={styles.miniBot}>
          {live && <span className={styles.miniRing} aria-hidden="true" />}
          <div className={styles.miniBotClip}>
            <Bot color={config.color} accessory={config.accessory} size={56} mood={mood} label={name} />
          </div>
          <span className={styles.miniLive} aria-hidden="true" />
        </div>
        <div className={styles.miniInfo}>
          <span className={styles.miniName}>{name}</span>
          <div className={styles.miniRow}>
            <span className={styles.miniBars} aria-hidden="true">
              {MINI_BARS.map((h, i) => (
                <span
                  key={i}
                  className={`${styles.miniBar} ${live ? styles.miniBarOn : ''}`}
                  style={{ height: h, animationDelay: `${-i * 0.07}s`, animationDuration: `${0.7 + (i % 5) * 0.12}s` }}
                />
              ))}
            </span>
            <span className={styles.miniStatus}>{miniStatus}</span>
          </div>
        </div>
        <div className={styles.miniActions}>
          {replayButton(40, 17)}
          <button
            type="button"
            className={`${styles.mic} ${styles.micMini} ${userTalking ? styles.micOn : ''}`}
            aria-pressed={userTalking}
            aria-label={micLabel}
            disabled={micDisabled}
            onClick={toggleMic}
          >
            <Icon name="mic" size={19} />
          </button>
          <IconButton label="Expandir" size={40} bordered onClick={() => setMini(false)} className={styles.round}>
            <Icon name="expand" size={17} />
          </IconButton>
          <button type="button" className={`${styles.end} ${styles.endMini}`} aria-label="Encerrar conversa por voz" title="Encerrar conversa por voz" onClick={end}>
            <Icon name="close" size={17} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <ModalLayout titleId="voz-titulo" maxWidth={540} radius={28} onClose={closeModal}>
      <div className={styles.top}>
        <span className={styles.live} aria-hidden="true" />
        <h1 id="voz-titulo" className={styles.title}>{name} · voz</h1>
        <span className={styles.project}>{folderName(config.projectPath)}</span>
        <IconButton label="Minimizar" tone="muted" size={40} onClick={() => setMini(true)} style={{ marginLeft: 'auto' }}>
          <Icon name="compress" size={18} />
        </IconButton>
        <IconButton label="Fechar" tone="muted" size={40} onClick={closeModal}>
          <Icon name="close" size={18} />
        </IconButton>
      </div>

      <div className={styles.stage} data-hue={hue}>
        <div className={styles.orb}>
          <span className={`${styles.ring} ${live ? styles.ringOn : ''}`} aria-hidden="true" />
          <span className={`${styles.ring} ${live ? styles.ringOn : ''}`} style={{ animationDelay: '0.8s' }} aria-hidden="true" />
          <span className={`${styles.ring} ${live ? styles.ringOn : ''}`} style={{ animationDelay: '1.6s' }} aria-hidden="true" />
          <span className={styles.glow} aria-hidden="true" />
          <div className={styles.bot}>
            <Bot color={config.color} accessory={config.accessory} size={170} bob mood={mood} label={`${name}, boneco ${config.color}`} />
          </div>
        </div>
        <Waveform color="var(--a-dot)" active={live} />
        <div className={styles.text}>
          <div className={styles.who}>{who}</div>
          <p className={`${styles.caption} selectable`}>{caption}</p>
          {(working || transcribing) && !speaking && <ThinkingDots />}
        </div>
      </div>

      <div className={styles.controls}>
        {replayButton(52, 22)}
        <button
          type="button"
          className={`${styles.mic} ${userTalking ? styles.micOn : ''}`}
          aria-pressed={userTalking}
          aria-label={micLabel}
          disabled={micDisabled}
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
