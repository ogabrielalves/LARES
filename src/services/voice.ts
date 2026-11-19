// Voz: transcrição local (whisper.cpp) — chamadas ao backend.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export const whisperReady = () => invoke<boolean>('whisper_ready');

export const whisperInstall = () => invoke<void>('whisper_install');

/** Envia o WAV (16 kHz, mono) em bytes puros e recebe o texto. */
export const transcribe = (wav: ArrayBuffer) => invoke<string>('transcribe', wav);

export const onWhisperProgress = (handler: (percent: number) => void): Promise<UnlistenFn> =>
  listen<{ percent: number }>('whisper://progress', (e) => handler(e.payload.percent));

export const voiceKeyReady = () => invoke<boolean>('voice_key_ready');

/** Guarda a chave do Fish Audio no computador (vazia apaga). */
export const setVoiceKey = (key: string) => invoke<void>('voice_set_key', { key });

/** Gera o áudio (MP3) da fala. */
/** `key` (opcional) testa uma chave que ainda não foi salva. */
export const speak = (text: string, voiceId: string, key?: string) =>
  invoke<ArrayBuffer>('speak', { text, voiceId, key: key?.trim() ? key.trim() : null });

/** Abre o site do Fish Audio no navegador. */
export const openFishSite = () => invoke<void>('open_fish_site');
