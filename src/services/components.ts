// Aba Componentes: verificação, instalação, remoção e teste de velocidade — chamadas ao backend.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { CuaStatus } from './computer';

export type Platform = 'windows' | 'linux' | 'macos';
export type Vendor = 'amd' | 'nvidia' | 'intel' | 'other';
export type EngineId = 'cpu' | 'vulkan' | 'cuda';
export type ModelId = 'small' | 'turbo';

export type Gpu = {
  name: string;
  vendor: Vendor;
  vramGb: number | null;
  driver: string | null;
  driverDate: string | null;
  driverOld: boolean;
  discrete: boolean;
};

export type Machine = { os: string | null; cpu: string | null; ramGb: number | null; gpus: Gpu[] };

export type ClaudeCheck = {
  path: string | null;
  version: string | null;
  loggedIn: boolean | null;
  authMethod: string | null;
};

export type EngineReport = {
  id: EngineId;
  installed: boolean;
  works: boolean;
  error: string | null;
  sizeBytes: number;
  busy: boolean;
};

export type ModelReport = {
  id: ModelId;
  installed: boolean;
  intact: boolean;
  sizeBytes: number;
  expectedBytes: number;
  busy: boolean;
};

export type WhisperReport = {
  version: string;
  engines: EngineReport[];
  models: ModelReport[];
  active: { engine: EngineId; model: ModelId } | null;
  vulkanSdk: { installed: boolean; version: string | null };
  vulkanSdkBytes: number;
  vulkanLinuxCommand: string;
  buildMissing: string[];
  cudaBytes: number;
  hasBuildLog: boolean;
};

export type FishStatus = {
  hasKey: boolean;
  state: 'ok' | 'missing' | 'rejected' | 'offline' | 'error';
  message: string | null;
  model: string;
};

export type Tool = {
  id: string;
  label: string;
  ok: boolean;
  version: string | null;
  hint: string | null;
  link: string | null;
};

export type Report = {
  platform: Platform;
  machine: Machine;
  whisper: WhisperReport;
  fish: FishStatus;
  screen: { ownControl: boolean; cua: CuaStatus; cuaWorks: boolean };
  build: Tool[];
};

export type BenchResult = {
  engine: EngineId;
  model: ModelId;
  seconds: number | null;
  gpuUsed: boolean;
  error: string | null;
};

export type Bench = { results: BenchResult[]; best: number | null; sampleSeconds: number };

/** Ids aceitos por instalar/remover. */
export type ComponentId = `engine:${EngineId}` | `model:${ModelId}` | 'vulkanSdk' | 'cua';

export type JobProgress = { id: string; percent: number; stage: string };

export const checkClaude = () => invoke<ClaudeCheck>('claude_check');
export const checkComponents = () => invoke<Report>('components_check');

export const installComponent = (id: ComponentId) => invoke<void>('components_install', { id });

/** Devolve quantos bytes foram liberados. */
export const removeComponent = (id: ComponentId) => invoke<number>('components_remove', { id });

export const buildLog = () => invoke<string>('components_build_log');

export const openComponentLink = (id: string) => invoke<void>('components_open_link', { id });

export const setWhisperChoice = (engine: EngineId, model: ModelId) => invoke<void>('whisper_set_choice', { engine, model });

export const runBenchmark = () => invoke<Bench>('whisper_benchmark');

export const onComponentProgress = (handler: (p: JobProgress) => void): Promise<UnlistenFn> =>
  listen<JobProgress>('components://progress', (e) => handler(e.payload));
