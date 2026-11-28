use crate::error::{AppError, AppResult};
use crate::infra::skills::{self, NewSkill, SkillView};

fn failed(e: String) -> AppError {
    AppError::Skills(e)
}

/// Habilidades que o agente desta pasta enxerga (pessoais, do projeto e da conta).
#[tauri::command]
pub fn skills_list(project_path: String) -> Vec<SkillView> {
    skills::list(&project_path)
}

/// O passo a passo de uma habilidade.
#[tauri::command]
pub fn skill_body(dir: String, project_path: String) -> AppResult<String> {
    skills::body(&dir, &project_path).map_err(failed)
}

/// Cria uma habilidade; devolve o nome final (o `/nome`).
#[tauri::command]
pub fn skill_create(skill: NewSkill) -> AppResult<String> {
    skills::create(&skill).map_err(failed)
}

#[tauri::command]
pub fn skill_delete(dir: String, project_path: String) -> AppResult<()> {
    skills::delete(&dir, &project_path).map_err(failed)
}
