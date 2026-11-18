/** Gravação de áudio do microfone, entregue como WAV 16 kHz mono 16 bits (o que o Whisper espera). */

export type Recording = {
  /** Para e devolve o WAV, ou `null` se não captou som nenhum. */
  stop: () => Promise<ArrayBuffer | null>;
  cancel: () => void;
};

const SAMPLE_RATE = 16000;
const SILENCE_PEAK = 0.01;

function encodeWav(pcm: Float32Array): ArrayBuffer {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, SAMPLE_RATE, true);
  v.setUint32(28, SAMPLE_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

async function toWav16k(encoded: ArrayBuffer): Promise<ArrayBuffer | null> {
  const ctx = new AudioContext();
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(encoded);
  } finally {
    void ctx.close();
  }
  const frames = Math.max(1, Math.ceil(audio.duration * SAMPLE_RATE));
  const off = new OfflineAudioContext(1, frames, SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  return peak < SILENCE_PEAK ? null : encodeWav(pcm);
}

/** Tempo de silêncio, depois que você falou, para considerar que terminou. */
const SILENCE_MS = 1800;
/** Se ninguém falar nada por este tempo, desiste. */
const NO_SPEECH_MS = 10000;
const POLL_MS = 100;

/** Observa o volume do microfone e avisa quando a pessoa começou a falar e depois ficou em silêncio. */
function watchSilence(stream: MediaStream, onSilence: () => void): () => void {
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const startedAt = Date.now();
  let floor = 0;
  let samples = 0;
  let spoke = false;
  let quietSince = 0;
  let fired = false;

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const now = Date.now();

    // Primeiros 400 ms: mede o ruído de fundo para ajustar o limite.
    if (now - startedAt < 400) {
      floor = (floor * samples + rms) / (samples + 1);
      samples++;
      return;
    }
    // O limite nunca passa de 0,04: mesmo que a pessoa já esteja falando nos primeiros 400 ms, voz baixa conta como voz.
    const loud = rms > Math.min(0.04, Math.max(0.015, floor * 3));
    if (loud) {
      spoke = true;
      quietSince = 0;
    } else if (spoke) {
      quietSince ||= now;
    }
    const silentLongEnough = spoke && quietSince > 0 && now - quietSince >= SILENCE_MS;
    const gaveUp = !spoke && now - startedAt >= NO_SPEECH_MS;
    if ((silentLongEnough || gaveUp) && !fired) {
      fired = true;
      onSilence();
    }
  }, POLL_MS);

  return () => {
    clearInterval(timer);
    void ctx.close();
  };
}

export async function startRecording(opts: { onSilence?: () => void } = {}): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  rec.start();
  const stopWatching = opts.onSilence ? watchSilence(stream, opts.onSilence) : () => undefined;
  const release = () => {
    stopWatching();
    stream.getTracks().forEach((t) => t.stop());
  };

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        rec.onstop = () => {
          release();
          new Blob(chunks).arrayBuffer().then(toWav16k).then(resolve, reject);
        };
        if (rec.state !== 'inactive') rec.stop();
        else rec.onstop?.(new Event('stop'));
      }),
    cancel: () => {
      rec.onstop = null;
      if (rec.state !== 'inactive') rec.stop();
      release();
    },
  };
}
