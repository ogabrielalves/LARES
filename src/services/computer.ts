// Controle de tela: estado e instalação do cua-driver — chamadas ao backend.
import { invoke } from '@tauri-apps/api/core';

export type CuaStatus = {
  installed: boolean;
  version: string | null;
  platform: 'windows' | 'linux' | 'macos';
  canInstall: boolean;
};

export const cuaStatus = () => invoke<CuaStatus>('cua_status');

/** Roda o instalador oficial (pode levar alguns minutos). */
export const cuaInstall = () => invoke<CuaStatus>('cua_install');
