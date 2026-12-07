//! Ponte entre o Claude e o cua-driver (https://github.com/trycua/cua, licença MIT).
//! O LARES repassa as mensagens MCP nos dois sentidos e, no caminho:
//! - põe o nome do Claude como sessão do cua-driver (aparece embaixo do cursor dele);
//! - descobre em qual janela o Claude está mexendo e desenha a borda azul em volta dela;
//! - esconde ferramentas que não devem ser usadas daqui (ex.: extensões com outra licença).

use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};

/// Ferramentas do cua-driver que o LARES não oferece ao Claude.
pub const HIDDEN_TOOLS: &[&str] = &[
    // instala extensões opcionais; a de percepção é AGPL e não pode ir junto do LARES
    "install_extension",
    "install_ffmpeg",
    // obsoletas
    "replay_trajectory",
    "get_accessibility_tree",
    // a sessão é do LARES (o nome do Claude); o Claude não precisa encerrá-la
    "end_session",
];

/// Prefixo dos pedidos que o próprio LARES manda ao cua-driver (as respostas não vão ao Claude).
const OWN_PREFIX: &str = "lares-";
static OWN_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn own_call(tool: &str, args: Value) -> Value {
    let n = OWN_SEQ.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    json!({
        "jsonrpc": "2.0", "id": format!("{OWN_PREFIX}{n}"), "method": "tools/call",
        "params": { "name": tool, "arguments": args }
    })
}

fn is_own(id: &Value) -> bool {
    id.as_str().is_some_and(|s| s.starts_with(OWN_PREFIX))
}

/// stdin do cua-driver; `None` depois de fechado.
type DriverIn = Mutex<Option<std::process::ChildStdin>>;

fn write_to(w: &DriverIn, line: &str) -> bool {
    let mut g = w.lock().unwrap();
    let Some(w) = g.as_mut() else { return false };
    writeln!(w, "{line}").and_then(|_| w.flush()).is_ok()
}

#[derive(Default)]
struct State {
    /// id da chamada -> (ferramenta, argumentos), para ler a resposta.
    pending: HashMap<String, (String, Value)>,
    /// ids de pedidos tools/list (para filtrar a resposta).
    list_ids: HashSet<String>,
    /// ferramentas que aceitam o campo `session`.
    session_tools: HashSet<String>,
    /// snapshot_id -> janela, para saber a janela de um element_token.
    snapshots: HashMap<String, (i64, i64)>,
}

fn key(id: &Value) -> String {
    id.to_string()
}

/// Junta `structuredContent` e textos que são JSON da resposta de uma ferramenta.
fn result_objects(result: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    if result["structuredContent"].is_object() {
        out.push(result["structuredContent"].clone());
    }
    if let Some(items) = result["content"].as_array() {
        for i in items {
            if let Some(t) = i["text"].as_str() {
                if let Ok(v) = serde_json::from_str::<Value>(t.trim()) {
                    if v.is_object() {
                        out.push(v);
                    }
                }
            }
        }
    }
    out
}

fn num(v: &Value) -> Option<i64> {
    v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse().ok()))
}

/// Acha (pid, window_id) nos argumentos de uma ação do cua-driver.
fn target_in(args: &Value, snapshots: &HashMap<String, (i64, i64)>) -> Option<(i64, Option<i64>)> {
    let t = &args["target"];
    if t["kind"] == "window" {
        if let Some(pid) = num(&t["pid"]) {
            return Some((pid, num(&t["window_id"])));
        }
    }
    if let Some(pid) = num(&args["pid"]) {
        return Some((pid, num(&args["window_id"])));
    }
    if let Some(tok) = args["element_token"].as_str() {
        if let Some(snap) = tok.split(':').next() {
            if let Some((pid, w)) = snapshots.get(snap) {
                return Some((*pid, Some(*w)));
            }
        }
    }
    None
}

/// Janela alvo de uma chamada (antes de executar).
fn call_target(name: &str, args: &Value, snapshots: &HashMap<String, (i64, i64)>) -> Option<(i64, Option<i64>)> {
    if name == "run_steps" {
        if let Some(t) = target_in(args, snapshots) {
            return Some(t);
        }
        // passos podem vir como {tool, args} ou {click: {...}}
        for step in args["steps"].as_array()?.iter().rev() {
            let inner = if step["args"].is_object() {
                &step["args"]
            } else {
                step.as_object()?.values().find(|v| v.is_object()).unwrap_or(&Value::Null)
            };
            if let Some(t) = target_in(inner, snapshots) {
                return Some(t);
            }
        }
        return None;
    }
    target_in(args, snapshots)
}

/// Ferramentas que só leem: não mudam a borda de lugar.
fn is_passive(name: &str) -> bool {
    matches!(
        name,
        "list_windows" | "list_apps" | "get_screen_size" | "get_cursor_position" | "get_config" | "get_guide"
            | "health_report" | "check_permissions" | "check_for_update" | "get_session" | "list_sessions"
            | "get_agent_cursor_state" | "get_recording_state" | "get_desktop_state" | "start_session"
    )
}

#[cfg(windows)]
fn show_frame(pid: i64, window: Option<i64>) {
    let hwnd = window.filter(|w| *w != 0).map(|w| w as isize).or_else(|| super::win::main_window_of(pid as u32));
    if let Some(h) = hwnd {
        super::overlay::frame_window(h);
    }
}

#[cfg(not(windows))]
fn show_frame(_pid: i64, _window: Option<i64>) {}

fn send_line(out: &Mutex<std::io::Stdout>, line: &str) -> bool {
    let mut o = out.lock().unwrap();
    writeln!(o, "{line}").and_then(|_| o.flush()).is_ok()
}

/// Roda a ponte. Devolve false se o cua-driver nem chegou a abrir.
pub fn run(driver: &Path, label: &str, agent: Option<String>) -> bool {
    let mut cmd = Command::new(driver);
    cmd.arg("mcp")
        .env("CUA_DRIVER_RS_TELEMETRY_ENABLED", "0")
        .env("CUA_TELEMETRY_ENABLED", "0")
        .env("CUA_DRIVER_RS_DISABLE_A11Y_ADVERTISE", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let Ok(mut child) = cmd.spawn() else { return false };
    let (Some(to_driver), Some(from_driver)) = (child.stdin.take(), child.stdout.take()) else {
        let _ = child.kill();
        return false;
    };
    let to_driver: Arc<DriverIn> = Arc::new(Mutex::new(Some(to_driver)));

    let state = Arc::new(Mutex::new(State::default()));
    let out = Arc::new(Mutex::new(std::io::stdout()));
    // Cursor do cua-driver escondido pelo fim da tarefa (volta na próxima ação).
    let cursor_hidden = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let agent_id = agent.clone();

    // Fim da tarefa: some a borda, o véu e o cursor.
    {
        let to_driver = to_driver.clone();
        let cursor_hidden = cursor_hidden.clone();
        let label = label.to_string();
        super::watch_idle(agent, move || {
            super::clear_overlay();
            let off = own_call("set_agent_cursor_enabled", json!({ "session": label, "enabled": false }));
            if write_to(&to_driver, &off.to_string()) {
                cursor_hidden.store(true, std::sync::atomic::Ordering::SeqCst);
            }
        });
    }

    // cua-driver -> Claude
    let reader = {
        let state = state.clone();
        let out = out.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(from_driver).lines() {
                let Ok(line) = line else { break };
                let Ok(mut msg) = serde_json::from_str::<Value>(&line) else {
                    if !send_line(&out, &line) {
                        break;
                    }
                    continue;
                };
                let id = key(&msg["id"]);
                if is_own(&msg["id"]) {
                    continue; // resposta a um pedido do próprio LARES
                }
                let mut changed = false;
                {
                    let mut st = state.lock().unwrap();
                    if st.list_ids.remove(&id) {
                        if let Some(tools) = msg["result"]["tools"].as_array_mut() {
                            tools.retain(|t| !HIDDEN_TOOLS.contains(&t["name"].as_str().unwrap_or("")));
                            for t in tools.iter() {
                                if t["inputSchema"]["properties"]["session"].is_object() {
                                    st.session_tools.insert(t["name"].as_str().unwrap_or("").to_string());
                                }
                            }
                            changed = true;
                        }
                    } else if let Some((name, args)) = st.pending.remove(&id) {
                        let objs = result_objects(&msg["result"]);
                        // guarda snapshot -> janela
                        for o in &objs {
                            if let (Some(s), Some(pid), Some(w)) =
                                (o["snapshot_id"].as_str(), num(&o["pid"]), num(&o["window_id"]))
                            {
                                st.snapshots.insert(s.to_string(), (pid, w));
                            }
                        }
                        let err = msg["result"]["isError"].as_bool().unwrap_or(false) || msg.get("error").is_some();
                        if !err {
                            if name == "launch_app" {
                                // a janela nova vem na resposta
                                if let Some(o) = objs.iter().find(|o| o["pid"].is_number()) {
                                    let w = o["windows"].as_array().and_then(|ws| ws.first()).and_then(|w| num(&w["window_id"]));
                                    show_frame(num(&o["pid"]).unwrap_or(0), w);
                                }
                            } else if name == "get_window_state" {
                                if let Some(t) = target_in(&args, &st.snapshots) {
                                    show_frame(t.0, t.1);
                                }
                            }
                        }
                    }
                }
                let text = if changed { msg.to_string() } else { line };
                if !send_line(&out, &text) {
                    break;
                }
            }
        })
    };

    // Claude -> cua-driver
    let stdin = std::io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let Ok(mut msg) = serde_json::from_str::<Value>(&line) else {
            if !write_to(&to_driver, &line) {
                break;
            }
            continue;
        };
        let method = msg["method"].as_str().unwrap_or("").to_string();
        let mut extra: Option<Value> = None;
        let mut changed = false;
        match method.as_str() {
            "tools/list" => {
                state.lock().unwrap().list_ids.insert(key(&msg["id"]));
            }
            "notifications/initialized" => {
                // Começa a sessão com o nome do Claude, que aparece embaixo do cursor.
                extra = Some(own_call(
                    "start_session",
                    json!({ "session": label, "cursor_badge": { "show_session_label": true } }),
                ));
            }
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or("").to_string();
                let refusal = if HIDDEN_TOOLS.contains(&name.as_str()) {
                    Some("Ferramenta indisponível no LARES.")
                } else if !super::screen_allowed(agent_id.as_deref()) {
                    Some(super::SCREEN_OFF_MESSAGE)
                } else {
                    None
                };
                if let Some(text) = refusal {
                    let resp = json!({
                        "jsonrpc": "2.0", "id": msg["id"],
                        "result": { "content": [{ "type": "text", "text": text }], "isError": true }
                    });
                    send_line(&out, &resp.to_string());
                    continue;
                }
                let mut st = state.lock().unwrap();
                if st.session_tools.contains(&name) {
                    if !msg["params"]["arguments"].is_object() {
                        msg["params"]["arguments"] = json!({});
                    }
                    msg["params"]["arguments"]["session"] = json!(label);
                    changed = true;
                }
                let args = msg["params"]["arguments"].clone();
                if !is_passive(&name) {
                    // nova ação depois do fim da tarefa: o cursor volta
                    if cursor_hidden.swap(false, std::sync::atomic::Ordering::SeqCst) {
                        let on = own_call("set_agent_cursor_enabled", json!({ "session": label, "enabled": true }));
                        write_to(&to_driver, &on.to_string());
                    }
                    if let Some((pid, w)) = call_target(&name, &args, &st.snapshots) {
                        show_frame(pid, w);
                    }
                }
                st.pending.insert(key(&msg["id"]), (name, args));
            }
            _ => {}
        }
        let text = if changed { msg.to_string() } else { line };
        if !write_to(&to_driver, &text) {
            break;
        }
        if let Some(e) = extra {
            write_to(&to_driver, &e.to_string());
        }
    }

    // Fim do stdin: o cua-driver encerra sozinho quando o stdin fecha.
    super::clear_overlay();
    drop(to_driver.lock().unwrap().take());
    let _ = reader.join();
    let _ = child.wait();
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_targets_in_every_shape() {
        let mut snaps = HashMap::new();
        snaps.insert("s0000002a".to_string(), (10, 99));
        assert_eq!(target_in(&json!({"pid": 5, "window_id": 7}), &snaps), Some((5, Some(7))));
        assert_eq!(target_in(&json!({"target": {"kind": "window", "pid": 5, "window_id": 8}}), &snaps), Some((5, Some(8))));
        assert_eq!(target_in(&json!({"element_token": "s0000002a:11"}), &snaps), Some((10, Some(99))));
        assert_eq!(target_in(&json!({"x": 1}), &snaps), None);
        let steps = json!({"steps": [{"tool": "click", "args": {"pid": 3, "window_id": 4}}, {"type_text": {"element_token": "s0000002a:2"}}]});
        assert_eq!(call_target("run_steps", &steps, &snaps), Some((10, Some(99))));
        assert_eq!(call_target("run_steps", &json!({"pid": 1, "steps": []}), &snaps), Some((1, None)));
    }

    #[test]
    fn reads_structured_and_text_json() {
        let r = json!({"content": [{"type": "text", "text": "{\"pid\":3,\"windows\":[{\"window_id\":44}]}"}, {"type": "image"}]});
        let objs = result_objects(&r);
        assert_eq!(objs.len(), 1);
        assert_eq!(objs[0]["windows"][0]["window_id"], 44);
        let r = json!({"structuredContent": {"snapshot_id": "s1", "pid": 1, "window_id": 2}, "content": []});
        assert_eq!(result_objects(&r)[0]["snapshot_id"], "s1");
    }
}
