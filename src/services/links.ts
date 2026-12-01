import { invoke } from '@tauri-apps/api/core';

/** Abre um link (http/https) no navegador padrão. */
export const openLink = (url: string) => invoke<void>('open_link', { url });
