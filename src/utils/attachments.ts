// Os anexos vão ao backend como lista de caminhos; o texto que o modelo lê sai de `src-tauri/src/prompts`.

export const fileBaseName = (path: string) => path.split(/[\\/]+/).filter(Boolean).pop() ?? path;
