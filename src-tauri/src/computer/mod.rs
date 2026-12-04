//! Controle da tela: um servidor MCP (stdio) que o próprio executável do LARES roda
//! quando é chamado com `--computer-mcp`. Cada Claude recebe esse servidor pelo `--mcp-config`.
//!
//! - Com o cua-driver instalado (https://github.com/trycua/cua, MIT), o LARES vira uma
//!   ponte para ele (`proxy`): funciona no Windows e no Linux, mexe nas janelas sem roubar
//!   o mouse e mostra o cursor animado do cua-driver com o nome do Claude.
//! - Sem ele, no Windows, usa as ferramentas próprias deste módulo (print, clique, teclado).
//!
//! Nos dois casos, no Windows, uma borda azul marca a janela em que o Claude está mexendo.

use std::io::{BufRead, Write};
use std::path::PathBuf;

use serde_json::{json, Value};

pub mod install;
#[cfg(windows)]
mod overlay;
mod proxy;
#[cfg(windows)]
mod win;

/// Argumento que faz o executável rodar como servidor de tela em vez de abrir a janela.
pub const MCP_FLAG: &str = "--computer-mcp";
/// Nome do Claude, mostrado embaixo do cursor do cua-driver.
pub const LABEL_FLAG: &str = "--label";

/// Ferramentas que só olham a tela: liberadas sem perguntar e permitidas no modo Só leitura.
pub const READ_ONLY_TOOLS: &[&str] = &[
    // próprias do LARES
    "mcp__computer__screenshot",
    "mcp__computer__list_windows",
    // do cua-driver
    "mcp__computer__get_window_state",
    "mcp__computer__get_desktop_state",
    "mcp__computer__list_apps",
    "mcp__computer__get_screen_size",
    "mcp__computer__get_cursor_position",
    "mcp__computer__zoom",
    "mcp__computer__verify_state",
    "mcp__computer__get_guide",
    "mcp__computer__get_browser_state",
];

/// Procura o cua-driver instalado pelo instalador oficial ou no PATH.
/// `LARES_CUA_DRIVER` aponta outro executável; `LARES_CUA_DRIVER=off` desliga.
pub fn find_cua_driver() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("LARES_CUA_DRIVER") {
        if p == "off" {
            return None;
        }
        let p = PathBuf::from(p);
        return p.is_file().then_some(p);
    }
    let exe = if cfg!(windows) { "cua-driver.exe" } else { "cua-driver" };
    let mut candidates = Vec::new();
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(PathBuf::from(local).join("Programs").join("Cua").join("cua-driver").join("bin").join(exe));
    }
    if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
        candidates.push(PathBuf::from(home).join(".local").join("bin").join(exe));
    }
    if let Some(path) = std::env::var_os("PATH") {
        candidates.extend(std::env::split_paths(&path).map(|d| d.join(exe)));
    }
    candidates.into_iter().find(|p| p.is_file())
}

/// Id do Claude, para o servidor de tela saber quando a tarefa dele terminou.
pub const AGENT_FLAG: &str = "--agent";

pub fn clean_id(agent_id: &str) -> String {
    agent_id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(64).collect()
}

/// Arquivo que o LARES atualiza quando um Claude termina uma resposta.
pub fn idle_signal_path(agent_id: &str) -> PathBuf {
    std::env::temp_dir().join(format!("lares-idle-{}", clean_id(agent_id)))
}

/// Avisa o servidor de tela daquele Claude que a tarefa acabou (some cursor, borda e véu).
pub fn signal_idle(agent_id: &str) {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let _ = std::fs::write(idle_signal_path(agent_id), now.to_string());
}

/// Fica olhando o aviso de "tarefa acabou" e chama `on_idle` a cada novo aviso.
pub fn watch_idle(agent_id: Option<String>, on_idle: impl Fn() + Send + 'static) {
    let Some(id) = agent_id else { return };
    let path = idle_signal_path(&id);
    std::thread::spawn(move || {
        let read = || std::fs::read_to_string(&path).unwrap_or_default();
        let mut last = read();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(200));
            let now = read();
            if now != last {
                last = now;
                on_idle();
            }
        }
    });
}

/// Arquivo com a chave "Liberar controle da máquina" de um Claude ("1" liga, outra coisa desliga).
fn screen_flag_path(agent_id: &str) -> PathBuf {
    std::env::temp_dir().join(format!("lares-screen-{}", clean_id(agent_id)))
}

/// Liga ou desliga o controle da máquina de um Claude (vale na hora, sem reiniciar).
pub fn set_screen_allowed(agent_id: &str, allowed: bool) {
    let _ = std::fs::write(screen_flag_path(agent_id), if allowed { "1" } else { "0" });
}

/// O Claude pode usar mouse, teclado e tela? Sem id (uso fora do LARES) sempre pode.
pub fn screen_allowed(agent: Option<&str>) -> bool {
    match agent {
        None => true,
        Some(id) => std::fs::read_to_string(screen_flag_path(id)).is_ok_and(|s| s.trim() == "1"),
    }
}

/// Resposta para o Claude quando a chave está desligada.
pub const SCREEN_OFF_MESSAGE: &str = "O controle da máquina está DESLIGADO para este Claude pelo usuário. \
Não use mouse, teclado nem prints da tela. Faça a tarefa por outros meios (comandos no terminal, \
abrir programas pelo nome, arquivos, APIs). Se só der para fazer pela tela, explique e peça ao \
usuário para ligar \"Liberar controle da máquina\" na conversa.";

/// Some com tudo que o LARES desenha na tela (cursor, borda e véu).
pub fn clear_overlay() {
    #[cfg(windows)]
    overlay::clear_all();
}

/// Deixa o nome seguro para ir na linha de comando e no cursor.
pub fn clean_label(name: &str) -> String {
    let s: String = name
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.'))
        .take(40)
        .collect();
    let s = s.trim().to_string();
    if s.is_empty() { "LARES".into() } else { s }
}

/// Maior lado do print enviado ao Claude (ele enxerga melhor imagens até esse tamanho).
const MAX_EDGE: f64 = 1568.0;
const MAX_PIXELS: f64 = 1_150_000.0;

const INSTRUCTIONS: &str = "Controla a tela deste computador (Windows). \
Fluxo: tire um screenshot para ver a tela; as coordenadas de click, move_mouse, scroll e drag \
são as do screenshot. Teclado (type_text, press_key) vai para a janela em foco: use window com \
action=focus antes de digitar. Depois de agir, tire outro screenshot para conferir o resultado. \
Um cursor azul mostra ao usuário onde você está agindo.";

/// Entrada do servidor "computer" no `--mcp-config` de um Claude (ver `infra::mcp_config`).
/// No Windows sempre existe; nos outros sistemas só com o cua-driver instalado.
pub fn server_entry(exe: &std::path::Path, agent_id: &str, name: &str) -> Option<Value> {
    if !cfg!(windows) && find_cua_driver().is_none() {
        return None;
    }
    Some(json!({
        "type": "stdio",
        "command": exe,
        "args": [MCP_FLAG, LABEL_FLAG, clean_label(name), AGENT_FLAG, clean_id(agent_id)]
    }))
}

// ---------- Geometria: coordenadas do print <-> pixels reais da tela ----------

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Geometry {
    /// Canto e tamanho da área de trabalho virtual (todos os monitores), em pixels físicos.
    pub vx: i32,
    pub vy: i32,
    pub vw: i32,
    pub vh: i32,
    /// Fator entre o print e a tela real (1.0 = mesmo tamanho).
    pub scale: f64,
}

impl Geometry {
    pub fn new(vx: i32, vy: i32, vw: i32, vh: i32) -> Self {
        let (w, h) = (vw.max(1) as f64, vh.max(1) as f64);
        let scale = 1f64.min(MAX_EDGE / w.max(h)).min((MAX_PIXELS / (w * h)).sqrt());
        Self { vx, vy, vw, vh, scale }
    }

    pub fn shot_size(&self) -> (u32, u32) {
        (
            ((self.vw as f64 * self.scale).round() as u32).max(1),
            ((self.vh as f64 * self.scale).round() as u32).max(1),
        )
    }

    /// Ponto do print -> ponto real da tela (limitado à área visível).
    pub fn to_screen(&self, x: f64, y: f64) -> (i32, i32) {
        let sx = self.vx as f64 + x / self.scale;
        let sy = self.vy as f64 + y / self.scale;
        (
            (sx.round() as i32).clamp(self.vx, self.vx + self.vw - 1),
            (sy.round() as i32).clamp(self.vy, self.vy + self.vh - 1),
        )
    }

    /// Ponto real da tela -> ponto do print.
    pub fn to_shot(&self, x: i32, y: i32) -> (i64, i64) {
        (
            ((x - self.vx) as f64 * self.scale).round() as i64,
            ((y - self.vy) as f64 * self.scale).round() as i64,
        )
    }
}

/// Reduz uma imagem BGRA (de cima para baixo) para RGB, tirando a média de cada bloco.
pub fn downscale_bgra_to_rgb(src: &[u8], sw: usize, sh: usize, dw: usize, dh: usize) -> Vec<u8> {
    let mut out = vec![0u8; dw * dh * 3];
    for dy in 0..dh {
        let y0 = dy * sh / dh;
        let y1 = ((dy + 1) * sh / dh).max(y0 + 1).min(sh);
        for dx in 0..dw {
            let x0 = dx * sw / dw;
            let x1 = ((dx + 1) * sw / dw).max(x0 + 1).min(sw);
            let (mut r, mut g, mut b, mut n) = (0u32, 0u32, 0u32, 0u32);
            for y in y0..y1 {
                let row = y * sw * 4;
                for x in x0..x1 {
                    let i = row + x * 4;
                    b += src[i] as u32;
                    g += src[i + 1] as u32;
                    r += src[i + 2] as u32;
                    n += 1;
                }
            }
            let o = (dy * dw + dx) * 3;
            let n = n.max(1);
            out[o] = (r / n) as u8;
            out[o + 1] = (g / n) as u8;
            out[o + 2] = (b / n) as u8;
        }
    }
    out
}

pub fn encode_png_rgb(rgb: &[u8], w: u32, h: u32) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w, h);
        enc.set_color(png::ColorType::Rgb);
        enc.set_depth(png::BitDepth::Eight);
        enc.set_compression(png::Compression::Fast);
        let mut writer = enc.write_header().map_err(|e| e.to_string())?;
        writer.write_image_data(rgb).map_err(|e| e.to_string())?;
    }
    Ok(out)
}

pub fn base64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        s.push(T[(n >> 18) as usize & 63] as char);
        s.push(T[(n >> 12) as usize & 63] as char);
        s.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        s.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    s
}

// ---------- Ferramentas ----------

fn tools() -> Value {
    let xy = |desc: &str| {
        json!({
            "type": "object",
            "properties": {
                "x": { "type": "number", "description": "X no screenshot" },
                "y": { "type": "number", "description": "Y no screenshot" }
            },
            "required": ["x", "y"],
            "description": desc
        })
    };
    let mut click = xy("");
    click["properties"]["button"] = json!({ "type": "string", "enum": ["left", "right", "middle"], "description": "Padrão: left" });
    click["properties"]["double"] = json!({ "type": "boolean", "description": "Clique duplo" });
    let mut scroll = xy("");
    scroll["properties"]["direction"] = json!({ "type": "string", "enum": ["up", "down", "left", "right"] });
    scroll["properties"]["amount"] = json!({ "type": "integer", "description": "Quantos 'cliques' da rodinha. Padrão: 3" });
    scroll["required"] = json!(["x", "y", "direction"]);

    json!([
        {
            "name": "screenshot",
            "description": "Tira um print de toda a tela. As coordenadas das outras ferramentas usam o tamanho deste print.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_windows",
            "description": "Lista as janelas abertas, com id, título, programa e posição (em coordenadas do screenshot).",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "window",
            "description": "Age numa janela pelo id de list_windows: focus (traz para frente, necessário antes de digitar), minimize, maximize, restore ou close.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "window_id": { "type": "integer" },
                    "action": { "type": "string", "enum": ["focus", "minimize", "maximize", "restore", "close"] }
                },
                "required": ["window_id", "action"]
            }
        },
        {
            "name": "open_app",
            "description": "Abre um programa, arquivo, pasta ou site. Ex.: \"notepad\", \"firefox\", \"calc\", \"C:\\\\Users\\\\x\\\\doc.txt\", \"https://exemplo.com\". Se não achar o app pelo nome, use press_key \"win\", type_text com o nome e press_key \"enter\".",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "target": { "type": "string" },
                    "arguments": { "type": "string", "description": "Argumentos de linha de comando (opcional)" }
                },
                "required": ["target"]
            }
        },
        { "name": "click", "description": "Clica num ponto da tela.", "inputSchema": click },
        { "name": "move_mouse", "description": "Move o mouse para um ponto (para passar o mouse por cima de algo).", "inputSchema": xy("") },
        { "name": "scroll", "description": "Rola a rodinha do mouse sobre um ponto.", "inputSchema": scroll },
        {
            "name": "drag",
            "description": "Arrasta com o botão esquerdo de um ponto até outro.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "from_x": { "type": "number" }, "from_y": { "type": "number" },
                    "to_x": { "type": "number" }, "to_y": { "type": "number" }
                },
                "required": ["from_x", "from_y", "to_x", "to_y"]
            }
        },
        {
            "name": "type_text",
            "description": "Digita um texto na janela em foco (\\n vira Enter).",
            "inputSchema": { "type": "object", "properties": { "text": { "type": "string" } }, "required": ["text"] }
        },
        {
            "name": "press_key",
            "description": "Aperta uma tecla ou combinação, ex.: \"enter\", \"esc\", \"ctrl+c\", \"alt+tab\", \"ctrl+shift+t\", \"win\", \"f5\".",
            "inputSchema": { "type": "object", "properties": { "keys": { "type": "string" } }, "required": ["keys"] }
        },
        {
            "name": "wait",
            "description": "Espera alguns segundos (máx. 10), por exemplo até um app terminar de abrir.",
            "inputSchema": { "type": "object", "properties": { "seconds": { "type": "number" } }, "required": ["seconds"] }
        }
    ])
}

#[cfg(windows)]
fn num(args: &Value, key: &str) -> Result<f64, String> {
    args[key].as_f64().ok_or_else(|| format!("Falta o número \"{key}\"."))
}

fn text(t: impl Into<String>) -> Value {
    json!({ "type": "text", "text": t.into() })
}

#[cfg(not(windows))]
fn call_tool(_name: &str, _args: &Value) -> Result<Vec<Value>, String> {
    Err("Neste sistema o controle de tela precisa do cua-driver: https://cua.ai/docs/cua-driver".into())
}

#[cfg(windows)]
fn call_tool(name: &str, args: &Value) -> Result<Vec<Value>, String> {
    let g = win::geometry();
    match name {
        "screenshot" => {
            let bgra = win::capture(&g)?;
            let (w, h) = g.shot_size();
            let rgb = downscale_bgra_to_rgb(&bgra, g.vw as usize, g.vh as usize, w as usize, h as usize);
            let png = encode_png_rgb(&rgb, w, h)?;
            Ok(vec![
                json!({ "type": "image", "data": base64(&png), "mimeType": "image/png" }),
                text(format!("Tela {w}x{h}. Use essas coordenadas em click, move_mouse, scroll e drag.")),
            ])
        }
        "list_windows" => {
            let list = win::list_windows();
            if list.is_empty() {
                return Ok(vec![text("Nenhuma janela aberta.")]);
            }
            let lines: Vec<String> = list
                .iter()
                .map(|w| {
                    if w.minimized {
                        return format!("[{}] \"{}\" ({}) minimizada", w.id, w.title, w.process);
                    }
                    let (x, y) = g.to_shot(w.left, w.top);
                    let (r, b) = g.to_shot(w.right, w.bottom);
                    format!("[{}] \"{}\" ({}) em x={x} y={y} {}x{}", w.id, w.title, w.process, r - x, b - y)
                })
                .collect();
            Ok(vec![text(lines.join("\n"))])
        }
        "window" => {
            let id = args["window_id"].as_i64().ok_or("Falta o window_id.")?;
            let action = args["action"].as_str().ok_or("Falta a action.")?;
            if matches!(action, "close" | "minimize") {
                overlay::hide_frame();
            } else {
                overlay::frame_window(id as isize);
            }
            win::window_action(id as isize, action)?;
            Ok(vec![text(format!("Feito: {action}."))])
        }
        "open_app" => {
            let target = args["target"].as_str().filter(|t| !t.trim().is_empty()).ok_or("Falta o target.")?;
            let pid = win::open(target.trim(), args["arguments"].as_str().unwrap_or(""))?;
            let extra = pid.map(|p| format!(" (processo {p})")).unwrap_or_default();
            Ok(vec![text(format!("Abrindo {target}{extra}. Espere um pouco e tire um screenshot para conferir."))])
        }
        "click" => {
            let (x, y) = g.to_screen(num(args, "x")?, num(args, "y")?);
            let button = args["button"].as_str().unwrap_or("left");
            let count = if args["double"].as_bool().unwrap_or(false) { 2 } else { 1 };
            overlay::frame_at(x, y);
            overlay::glide_to(x, y);
            win::click(x, y, button, count)?;
            Ok(vec![text("Clicado.")])
        }
        "move_mouse" => {
            let (x, y) = g.to_screen(num(args, "x")?, num(args, "y")?);
            overlay::frame_at(x, y);
            overlay::glide_to(x, y);
            win::move_mouse(x, y)?;
            Ok(vec![text("Mouse movido.")])
        }
        "scroll" => {
            let (x, y) = g.to_screen(num(args, "x")?, num(args, "y")?);
            let dir = args["direction"].as_str().ok_or("Falta a direction.")?;
            let amount = args["amount"].as_i64().unwrap_or(3).clamp(1, 30) as i32;
            overlay::frame_at(x, y);
            overlay::glide_to(x, y);
            win::scroll(x, y, dir, amount)?;
            Ok(vec![text("Rolado.")])
        }
        "drag" => {
            let from = g.to_screen(num(args, "from_x")?, num(args, "from_y")?);
            let to = g.to_screen(num(args, "to_x")?, num(args, "to_y")?);
            overlay::frame_at(from.0, from.1);
            overlay::glide_to(from.0, from.1);
            win::drag(from, to)?;
            Ok(vec![text("Arrastado.")])
        }
        "type_text" => {
            let t = args["text"].as_str().ok_or("Falta o text.")?;
            overlay::frame_foreground();
            win::type_text(t)?;
            Ok(vec![text(format!("Digitado ({} caracteres).", t.chars().count()))])
        }
        "press_key" => {
            let keys = args["keys"].as_str().ok_or("Falta keys.")?;
            overlay::frame_foreground();
            win::press_keys(keys)?;
            Ok(vec![text(format!("Apertado: {keys}."))])
        }
        "wait" => {
            let s = num(args, "seconds")?.clamp(0.0, 10.0);
            std::thread::sleep(std::time::Duration::from_millis((s * 1000.0) as u64));
            Ok(vec![text("Pronto.")])
        }
        _ => Err(format!("Ferramenta desconhecida: {name}")),
    }
}

// ---------- Protocolo MCP (JSON-RPC por linhas no stdin/stdout) ----------

pub fn handle_message(msg: &Value) -> Option<Value> {
    handle_message_for(msg, None)
}

fn handle_message_for(msg: &Value, agent: Option<&str>) -> Option<Value> {
    // Sem id é notificação (ex.: notifications/initialized): não tem resposta.
    let id = msg.get("id").filter(|v| !v.is_null())?.clone();
    let method = msg["method"].as_str().unwrap_or("");
    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "lares-computer", "version": env!("CARGO_PKG_VERSION") },
            "instructions": INSTRUCTIONS
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => {
            let p = &msg["params"];
            let name = p["name"].as_str().unwrap_or("");
            let empty = json!({});
            let args = if p["arguments"].is_object() { &p["arguments"] } else { &empty };
            if !screen_allowed(agent) {
                return Some(json!({
                    "jsonrpc": "2.0", "id": id,
                    "result": { "content": [text(SCREEN_OFF_MESSAGE)], "isError": true }
                }));
            }
            Ok(match call_tool(name, args) {
                Ok(content) => json!({ "content": content }),
                Err(e) => json!({ "content": [text(e)], "isError": true }),
            })
        }
        _ => Err(format!("Método desconhecido: {method}")),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err(m) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": m } }),
    })
}

pub fn run_mcp_server() {
    crate::logfile::mcp_started(LOG);
    #[cfg(windows)]
    win::init_dpi();
    let args: Vec<String> = std::env::args().collect();
    let value_of = |flag: &str| args.iter().position(|a| a == flag).and_then(|i| args.get(i + 1)).cloned();
    let label = value_of(LABEL_FLAG).map(|s| clean_label(&s)).unwrap_or_else(|| "LARES".into());
    let agent = value_of(AGENT_FLAG).map(|s| clean_id(&s)).filter(|s| !s.is_empty());
    if let Some(driver) = find_cua_driver() {
        crate::logfile::write(LOG, format!("usando o cua-driver em {}", driver.display()));
        if proxy::run(&driver, &label, agent.clone()) {
            crate::logfile::write(LOG, "encerrado (cua-driver)");
            return;
        }
        crate::logfile::write(LOG, "o cua-driver não abriu; seguindo com as ferramentas próprias");
    }
    // Ferramentas próprias: ao fim de cada tarefa, some com o cursor, a borda e o véu.
    watch_idle(agent.clone(), clear_overlay);
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    let mut first = true;
    let why = loop {
        let mut line = String::new();
        match stdin.lock().read_line(&mut line) {
            Ok(0) => break "a entrada fechou (o Claude encerrou a conexão)".to_string(),
            Ok(_) => {}
            Err(e) => {
                crate::logfile::error(LOG, format!("erro lendo a entrada: {e}"));
                break "erro na entrada".to_string();
            }
        }
        if line.trim().is_empty() {
            continue;
        }
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            crate::logfile::write(LOG, format!("linha que não é JSON: {}", line.trim()));
            continue;
        };
        crate::vault_mcp::log_message(LOG, &msg, &mut first);
        if let Some(resp) = handle_message_for(&msg, agent.as_deref()) {
            if let Err(e) = writeln!(stdout, "{resp}").and_then(|_| stdout.flush()) {
                crate::logfile::error(LOG, format!("erro escrevendo a resposta: {e}"));
                break "erro na saída".to_string();
            }
        }
    };
    crate::logfile::write(LOG, format!("encerrado: {why}"));
}

const LOG: &str = "mcp computer";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn geometry_scales_big_screens() {
        let g = Geometry::new(0, 0, 2560, 1080);
        let (w, h) = g.shot_size();
        assert_eq!(w, 1568);
        assert!(h < 700 && (w * h) as f64 <= MAX_PIXELS + 2000.0);
        assert_eq!(g.to_screen(784.0, 330.0), (1280, 539));
        assert_eq!(g.to_shot(1280, 539), (784, 330));
        // fora da tela fica na borda
        assert_eq!(g.to_screen(99999.0, -5.0), (2559, 0));
    }

    #[test]
    fn geometry_keeps_small_screens_and_offsets() {
        let g = Geometry::new(-1280, 0, 1280, 720);
        assert_eq!(g.scale, 1.0);
        assert_eq!(g.to_screen(0.0, 0.0), (-1280, 0));
        assert_eq!(g.to_shot(-1280, 10), (0, 10));
    }

    #[test]
    fn idle_signal_is_seen_by_the_watcher() {
        let id = format!("teste-{}", std::process::id());
        let (tx, rx) = std::sync::mpsc::channel();
        watch_idle(Some(id.clone()), move || {
            let _ = tx.send(());
        });
        std::thread::sleep(std::time::Duration::from_millis(300));
        signal_idle(&id);
        assert!(rx.recv_timeout(std::time::Duration::from_secs(3)).is_ok());
        let _ = std::fs::remove_file(idle_signal_path(&id));
    }

    #[test]
    fn screen_switch_blocks_tools() {
        let id = format!("tela-{}", std::process::id());
        let call = json!({"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"wait","arguments":{"seconds":0}}});
        // sem arquivo = desligado
        let off = handle_message_for(&call, Some(&id)).unwrap();
        assert_eq!(off["result"]["isError"], true);
        assert!(off["result"]["content"][0]["text"].as_str().unwrap().contains("DESLIGADO"));
        set_screen_allowed(&id, true);
        assert!(screen_allowed(Some(&id)));
        set_screen_allowed(&id, false);
        assert!(!screen_allowed(Some(&id)));
        // a lista de ferramentas continua (para ligar na hora sem reiniciar)
        let list = handle_message_for(&json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}), Some(&id)).unwrap();
        assert!(list["result"]["tools"].as_array().is_some_and(|t| !t.is_empty()));
        assert!(screen_allowed(None));
        let _ = std::fs::remove_file(screen_flag_path(&id));
    }

    #[test]
    fn labels_are_safe() {
        assert_eq!(clean_label("Lucas"), "Lucas");
        assert_eq!(clean_label("  Júlia \"; rm -rf"), "Júlia  rm -rf");
        assert_eq!(clean_label("\"\"\""), "LARES");
        assert_eq!(clean_label(&"a".repeat(100)).len(), 40);
    }

    #[test]
    fn base64_matches_reference() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn downscale_averages_blocks() {
        // 2x1 BGRA: azul puro e vermelho puro -> 1 pixel roxo
        let src = [255, 0, 0, 255, 0, 0, 255, 255];
        assert_eq!(downscale_bgra_to_rgb(&src, 2, 1, 1, 1), vec![127, 0, 127]);
        let png = encode_png_rgb(&[1, 2, 3], 1, 1).unwrap();
        assert_eq!(&png[1..4], b"PNG");
    }

    #[test]
    fn mcp_handshake_and_tools() {
        let init = handle_message(&json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}})).unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
        assert!(handle_message(&json!({"jsonrpc":"2.0","method":"notifications/initialized"})).is_none());
        let list = handle_message(&json!({"jsonrpc":"2.0","id":2,"method":"tools/list"})).unwrap();
        let names: Vec<&str> = list["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        for n in ["screenshot", "list_windows", "window", "open_app", "click", "type_text", "press_key"] {
            assert!(names.contains(&n), "falta {n}");
        }
        for t in ["mcp__computer__screenshot", "mcp__computer__list_windows"] {
            assert!(READ_ONLY_TOOLS.contains(&t));
            assert!(names.contains(&t.trim_start_matches("mcp__computer__")));
        }
        let bad = handle_message(&json!({"jsonrpc":"2.0","id":3,"method":"nada"})).unwrap();
        assert!(bad["error"].is_object());
        let unknown = handle_message(&json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"x"}})).unwrap();
        assert_eq!(unknown["result"]["isError"], true);
    }
}
