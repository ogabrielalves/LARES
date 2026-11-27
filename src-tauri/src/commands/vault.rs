use crate::error::AppResult;
use crate::infra::vault::{self, ItemInput, ItemView};

/// Itens do cofre (sem o valor dos secretos).
#[tauri::command]
pub fn vault_list() -> Vec<ItemView> {
    vault::list()
}

/// Cria ou edita um item. Devolve o id.
#[tauri::command]
pub fn vault_save(item: ItemInput) -> AppResult<u64> {
    vault::save(item)
}

#[tauri::command]
pub fn vault_delete(id: u64) -> AppResult<()> {
    vault::delete(id)
}

/// Valor de um item, para copiar.
#[tauri::command]
pub fn vault_value(id: u64) -> AppResult<String> {
    vault::value(id)
}
