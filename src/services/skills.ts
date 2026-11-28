// Habilidades (skills do Claude Code): o passo a passo de um tipo de tarefa, num SKILL.md.
import { invoke } from '@tauri-apps/api/core';

/** `user`: vale em todo projeto · `project`: só neste projeto (Local) · `account`: sincronizada da conta. */
export type SkillSource = 'user' | 'project' | 'account';

export type Skill = { name: string; description: string; source: SkillSource; dir: string; deletable: boolean };

export type NewSkill = { projectPath: string; source: 'user' | 'project'; name: string; description: string; body: string };

export const skillsList = (projectPath: string) => invoke<Skill[]>('skills_list', { projectPath });
export const skillBody = (dir: string, projectPath: string) => invoke<string>('skill_body', { dir, projectPath });
/** Devolve o nome final da habilidade (o que vira `/nome`). */
export const skillCreate = (skill: NewSkill) => invoke<string>('skill_create', { skill });
export const skillDelete = (dir: string, projectPath: string) => invoke<void>('skill_delete', { dir, projectPath });
/** Lista inteira das habilidades desligadas num agente que está rodando. */
export const setAgentSkills = (id: string, disabled: string[]) => invoke<void>('set_skills', { id, disabled });

/** Nome do comando a partir do nome que a pessoa digitou (igual ao do app). */
export const skillSlug = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
