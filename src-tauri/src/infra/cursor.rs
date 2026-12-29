use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::domain::agent::PermissionMode;
use crate::error::{AppError, AppResult};
use crate::infra::codex;

fn user_config_dir() -> Option<PathBuf> {
    let set = |key: &str| std::env::var_os(key).filter(|v| !v.is_empty()).map(PathBuf::from);
    set("CURSOR_CONFIG_DIR")
        .or_else(|| set("XDG_CONFIG_HOME").map(|d| d.join("cursor")))
        .or_else(|| super::engines::home().map(|h| h.join(".cursor")))
}

fn isolated_config(user: Option<Value>) -> Value {
    let mut cfg = user
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({ "version": 1, "permissions": { "allow": [], "deny": [] } }));
    cfg["approvalMode"] = json!("allowlist");
    cfg
}

pub(crate) fn config_dir() -> AppResult<PathBuf> {
    let fail = |e: std::io::Error| AppError::SpawnFailed(format!("Pasta do Cursor no LARES: {e}"));
    let dir = crate::config::data_dir().join("cursor");
    std::fs::create_dir_all(&dir).map_err(fail)?;
    let user = user_config_dir()
        .and_then(|d| std::fs::read_to_string(d.join("cli-config.json")).ok())
        .and_then(|s| serde_json::from_str(&s).ok());
    let temp = dir.join(format!("cli-config.{}.tmp", uuid::Uuid::new_v4()));
    std::fs::write(&temp, isolated_config(user).to_string()).map_err(fail)?;
    std::fs::rename(&temp, dir.join("cli-config.json")).map_err(fail)?;
    Ok(dir)
}

pub fn command() -> AppResult<Command> {
    let binary = super::engines::find_cursor()
        .ok_or_else(|| AppError::SpawnFailed("Instale o Cursor CLI (cursor-agent).".into()))?;
    let mut cmd = Command::new(binary);
    cmd.arg("acp").env("CURSOR_CONFIG_DIR", config_dir()?);
    Ok(cmd)
}

pub async fn logged_in() -> bool {
    let Some(path) = super::engines::find_cursor() else { return false };
    let mut cmd = Command::new(path);
    cmd.args(["status", "--format", "json"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    match tokio::time::timeout(Duration::from_secs(20), cmd.output()).await {
        Ok(Ok(out)) => serde_json::from_slice::<Value>(&out.stdout).is_ok_and(|v| v["isAuthenticated"] == true),
        _ => false,
    }
}

pub const EFFORT_OPTIONS: [&str; 3] = ["effort", "reasoning_effort", "reasoning"];

#[derive(Serialize)]
pub struct CursorModel {
    id: String,
    name: String,
    desc: String,
    efforts: Vec<&'static str>,
}

#[derive(Serialize)]
pub struct CliModel {
    id: String,
    name: String,
    desc: &'static str,
}

/// `cursor-agent --list-models`: linhas `id - Nome`.
fn parse_cli_models(out: &str) -> Vec<CliModel> {
    out.lines()
        .filter_map(|l| l.trim().split_once(" - "))
        .filter(|(id, _)| !id.contains(' '))
        .map(|(id, name)| CliModel { id: id.to_string(), name: name.replace('\u{200b}', "").trim().to_string(), desc: "Cursor" })
        .collect()
}

pub async fn cli_models() -> AppResult<Vec<CliModel>> {
    let path = super::engines::find_cursor().ok_or_else(|| AppError::SpawnFailed("Instale o Cursor CLI (cursor-agent).".into()))?;
    let mut cmd = Command::new(path);
    cmd.arg("--list-models").env("CURSOR_CONFIG_DIR", config_dir()?).stdin(Stdio::null()).kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    let out = tokio::time::timeout(Duration::from_secs(30), cmd.output())
        .await
        .map_err(|_| AppError::SpawnFailed("O Cursor demorou para listar os modelos.".into()))?
        .map_err(|e| AppError::SpawnFailed(e.to_string()))?;
    let models = parse_cli_models(&String::from_utf8_lossy(&out.stdout));
    if models.is_empty() {
        return Err(AppError::SpawnFailed("O Cursor não informou modelos. Confira o login com `cursor-agent status`.".into()));
    }
    Ok(models)
}

pub fn client_capabilities() -> Value {
    json!({ "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false, "_meta": { "parameterizedModelPicker": true } })
}

pub fn model_id(saved: &str) -> &str {
    saved.split('[').next().unwrap_or("").trim()
}

fn parse_model(model: &Value) -> Option<CursorModel> {
    let id = model["value"].as_str()?;
    let levels: Vec<String> = model["configOptions"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|o| o["id"].as_str().is_some_and(|id| EFFORT_OPTIONS.contains(&id)))
        .and_then(|o| o["options"].as_array())
        .map(|a| a.iter().filter_map(|x| x["value"].as_str().map(String::from)).collect())
        .unwrap_or_default();
    let efforts: Vec<&'static str> =
        ["low", "medium", "high", "max"].into_iter().filter(|e| super::opencode::effort_value(e, &levels).is_some()).collect();
    let desc = if efforts.is_empty() { "Sem esforço ajustável" } else { "Esforço ajustável" };
    Some(CursorModel { id: id.to_string(), name: model["name"].as_str().unwrap_or(id).to_string(), desc: desc.to_string(), efforts })
}

pub async fn models(cwd: &Path) -> AppResult<Vec<CursorModel>> {
    let mut cmd = command()?;
    cmd.current_dir(cwd);
    let result = codex::query(
        "Cursor",
        cmd,
        json!({ "protocolVersion": 1, "clientCapabilities": client_capabilities() }),
        false,
        "cursor/list_available_models",
        json!({}),
    )
    .await?;
    let models: Vec<CursorModel> = result["models"].as_array().into_iter().flatten().filter_map(parse_model).collect();
    if models.is_empty() {
        return Err(AppError::SpawnFailed("O Cursor não informou modelos. Confira o login com `cursor-agent status`.".into()));
    }
    Ok(models)
}

const DASHBOARD: &str = "https://api2.cursor.sh/aiserver.v1.DashboardService";

fn auth_file() -> Option<PathBuf> {
    let set = |key: &str| std::env::var_os(key).filter(|v| !v.is_empty()).map(PathBuf::from);
    let home = super::engines::home();
    if cfg!(windows) {
        set("APPDATA").or_else(|| home.map(|h| h.join("AppData").join("Roaming"))).map(|d| d.join("Cursor").join("auth.json"))
    } else if cfg!(target_os = "macos") {
        home.map(|h| h.join(".cursor").join("auth.json"))
    } else {
        set("XDG_CONFIG_HOME").or_else(|| home.map(|h| h.join(".config"))).map(|d| d.join("cursor").join("auth.json"))
    }
}

fn access_token() -> AppResult<String> {
    auth_file()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|auth| auth["accessToken"].as_str().map(String::from))
        .filter(|token| !token.is_empty() && token.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)))
        .ok_or_else(|| AppError::SpawnFailed("Não achei o login do Cursor. Rode `cursor-agent login`.".into()))
}

async fn dashboard(method: &str, token: &str) -> AppResult<Value> {
    let config = format!(
        "url = \"{DASHBOARD}/{method}\"\nheader = \"Authorization: Bearer {token}\"\nheader = \"Content-Type: application/json\"\nheader = \"Connect-Protocol-Version: 1\"\ndata = \"{{}}\"\nsilent\nwrite-out = \"%{{http_code}}\"\n"
    );
    let mut cmd = Command::new(crate::config::CURL);
    cmd.args(["-K", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    crate::config::hide_console(&mut cmd);
    let run = async {
        let mut child = cmd.spawn()?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(config.as_bytes()).await?;
        }
        child.wait_with_output().await
    };
    let out = tokio::time::timeout(Duration::from_secs(20), run)
        .await
        .map_err(|_| AppError::SpawnFailed("O Cursor demorou demais para responder.".into()))?
        .map_err(|e| AppError::SpawnFailed(format!("Não consegui consultar o Cursor: {e}")))?;
    if !out.status.success() {
        return Err(AppError::SpawnFailed("Sem conexão com o Cursor.".into()));
    }
    let split = out.stdout.len().saturating_sub(3);
    match String::from_utf8_lossy(&out.stdout[split..]).as_ref() {
        "200" => serde_json::from_slice(&out.stdout[..split])
            .map_err(|_| AppError::SpawnFailed("Não entendi a resposta do Cursor.".into())),
        "401" | "403" => Err(AppError::SpawnFailed("O login do Cursor venceu. Rode `cursor-agent login`.".into())),
        status => Err(AppError::SpawnFailed(format!("O Cursor respondeu com erro ({status})."))),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorLimit {
    label: &'static str,
    used_percent: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorUsage {
    plan: Option<String>,
    resets_at: Option<u64>,
    limits: Vec<CursorLimit>,
    extra_used: Option<f64>,
    extra_limit: Option<f64>,
    team_used: Option<f64>,
}

fn number(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str()?.parse().ok())
}

fn parse_usage(period: &Value, plan: &Value) -> CursorUsage {
    let used = &period["planUsage"];
    let total = number(&used["totalPercentUsed"]).or_else(|| {
        let limit = number(&used["limit"]).filter(|l| *l > 0.0)?;
        Some(number(&used["includedSpend"]).unwrap_or(0.0) * 100.0 / limit)
    });
    let limits = [
        ("Uso do plano", total),
        ("Modelos automáticos", number(&used["autoPercentUsed"])),
        ("Modelos escolhidos (API)", number(&used["apiPercentUsed"])),
    ]
    .into_iter()
    .filter_map(|(label, pct)| Some(CursorLimit { label, used_percent: pct? }))
    .collect();
    let dollars = |key: &str| number(&period["spendLimitUsage"][key]).map(|cents| cents / 100.0);
    CursorUsage {
        plan: plan["planInfo"]["planName"].as_str().map(String::from),
        resets_at: number(&period["billingCycleEnd"]).filter(|ms| *ms > 0.0).map(|ms| (ms / 1000.0) as u64),
        limits,
        extra_used: dollars("individualUsed"),
        extra_limit: dollars("individualLimit"),
        team_used: dollars("pooledUsed"),
    }
}

pub async fn usage() -> AppResult<CursorUsage> {
    let token = access_token()?;
    let (period, plan) = tokio::join!(dashboard("GetCurrentPeriodUsage", &token), dashboard("GetPlanInfo", &token));
    Ok(parse_usage(&period?, &plan.unwrap_or_default()))
}

pub fn mode(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::Auto => "agent",
        PermissionMode::Plan => "plan",
        PermissionMode::Ask | PermissionMode::ReadOnly => "ask",
    }
}

pub fn merge_call(call: &mut Value, update: &Value) {
    if !call.is_object() {
        *call = json!({});
    }
    for key in ["kind", "title", "rawInput", "content"] {
        let v = &update[key];
        let empty = v.is_null() || v.as_object().is_some_and(|o| o.is_empty());
        if !empty {
            call[key] = v.clone();
        }
    }
}

pub fn tool(call: &Value) -> (String, Value) {
    let raw = &call["rawInput"];
    let title = call["title"].as_str().unwrap_or("tool");
    if let (Some(server), Some(name)) = (raw["providerIdentifier"].as_str(), raw["toolName"].as_str()) {
        return (format!("mcp__{server}__{name}"), raw["args"].clone());
    }
    match raw["_toolName"].as_str() {
        Some("createPlan") => return ("ExitPlanMode".into(), json!({ "plan": raw["plan"] })),
        Some("updateTodos") => return ("TodoWrite".into(), json!({ "todos": raw["todos"] })),
        _ => {}
    }
    let diff = call["content"].as_array().and_then(|c| c.iter().find(|x| x["type"] == "diff"));
    let path = || {
        diff.and_then(|d| d["path"].as_str())
            .or_else(|| raw["path"].as_str())
            .map(|p| json!(p))
            .unwrap_or(Value::Null)
    };
    match call["kind"].as_str().unwrap_or("") {
        "execute" => ("Bash".into(), json!({ "command": raw["command"].as_str().unwrap_or_else(|| title.trim_matches('`')) })),
        "read" => ("Read".into(), json!({ "file_path": path() })),
        "edit" => {
            let old = diff.and_then(|d| d["oldText"].as_str());
            let new = diff.and_then(|d| d["newText"].as_str()).unwrap_or("");
            if old == Some("-- /dev/null") {
                let content = new.split_once('\n').map(|(_, rest)| rest).unwrap_or("");
                ("Write".into(), json!({ "file_path": path(), "content": content }))
            } else {
                ("Edit".into(), json!({ "file_path": path(), "old_string": old.unwrap_or(""), "new_string": new }))
            }
        }
        "delete" => ("Delete".into(), json!({ "file_path": path() })),
        "search" if raw["pattern"].is_string() => ("Grep".into(), raw.clone()),
        "fetch" if raw["url"].is_string() => ("WebFetch".into(), raw.clone()),
        _ => (title.to_string(), raw.clone()),
    }
}

pub fn output(update: &Value) -> (String, bool) {
    let raw = &update["rawOutput"];
    let failed = update["status"] == "failed" || raw["exitCode"].as_i64().is_some_and(|c| c != 0);
    let text = if let Some(content) = raw["content"].as_str() {
        content.to_string()
    } else if raw["stdout"].is_string() || raw["stderr"].is_string() {
        format!("{}{}", raw["stdout"].as_str().unwrap_or(""), raw["stderr"].as_str().unwrap_or(""))
    } else {
        super::opencode::content_text(&update["content"])
    };
    (text, failed)
}

fn questions(params: &Value) -> &[Value] {
    params["questions"].as_array().map(Vec::as_slice).unwrap_or_default()
}

pub fn question_input(params: &Value) -> Value {
    let list: Vec<Value> = questions(params)
        .iter()
        .map(|q| {
            let options: Vec<Value> = q["options"].as_array().into_iter().flatten().map(|o| json!({ "label": o["label"] })).collect();
            json!({ "question": q["prompt"], "header": params["title"], "multiSelect": q["allowMultiple"] == true, "options": options })
        })
        .collect();
    json!({ "questions": list })
}

fn selected_ids(question: &Value, answer: &str) -> (Vec<Value>, String) {
    let options = question["options"].as_array().map(Vec::as_slice).unwrap_or_default();
    let mut rest = answer;
    let mut ids = Vec::new();
    while !rest.is_empty() {
        let found = options.iter().find_map(|o| {
            let after = rest.strip_prefix(o["label"].as_str()?)?;
            let after = if after.is_empty() { after } else { after.strip_prefix(", ")? };
            Some((o["id"].clone(), after))
        });
        let Some((id, after)) = found else { break };
        ids.push(id);
        rest = after;
    }
    (ids, rest.to_string())
}

pub fn question_outcome(params: &Value, answers: Option<&Value>) -> Value {
    let skipped = |reason: String| json!({ "outcome": { "outcome": "skipped", "reason": reason } });
    let Some(answers) = answers.filter(|a| a.is_object()) else {
        return skipped(crate::prompts::deny_message(None).into());
    };
    let mut picked = Vec::new();
    let mut free = false;
    let mut spoken = Vec::new();
    for q in questions(params) {
        let prompt = q["prompt"].as_str().unwrap_or("");
        let answer = answers[prompt].as_str().unwrap_or("");
        let (ids, rest) = selected_ids(q, answer);
        free |= !rest.is_empty() || ids.is_empty();
        spoken.push(format!("{prompt} -> {answer}"));
        picked.push(json!({ "questionId": q["id"], "selectedOptionIds": ids }));
    }
    if free {
        return skipped(format!("O usuário respondeu com as próprias palavras: {}", spoken.join("; ")));
    }
    json!({ "outcome": { "outcome": "answered", "answers": picked } })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_runs_unrestricted() {
        let cfg = isolated_config(Some(json!({ "approvalMode": "unrestricted", "model": { "modelId": "x" } })));
        assert_eq!(cfg["approvalMode"], "allowlist");
        assert_eq!(cfg["model"]["modelId"], "x");
        assert_eq!(isolated_config(None)["approvalMode"], "allowlist");
    }

    #[test]
    fn ask_mode_is_read_only() {
        assert_eq!(mode(PermissionMode::Ask), "ask");
        assert_eq!(mode(PermissionMode::ReadOnly), "ask");
        assert_eq!(mode(PermissionMode::Auto), "agent");
        assert_eq!(mode(PermissionMode::Plan), "plan");
    }

    #[test]
    fn names_tools_for_the_screen() {
        let mut call = json!({});
        merge_call(&mut call, &json!({ "kind": "other", "title": "MCP: tool", "rawInput": {} }));
        merge_call(&mut call, &json!({ "rawInput": { "providerIdentifier": "lares", "toolName": "vault_save", "args": { "value": "s" } } }));
        let (name, input) = tool(&call);
        assert_eq!(name, "mcp__lares__vault_save");
        assert_eq!(input["value"], "s");

        let edit = json!({ "kind": "edit", "content": [{ "type": "diff", "path": "/a", "oldText": "x", "newText": "y" }] });
        assert_eq!(tool(&edit).0, "Edit");
        let new = json!({ "kind": "edit", "content": [{ "type": "diff", "path": "/b", "oldText": "-- /dev/null", "newText": "++ b//b\noi" }] });
        let (name, input) = tool(&new);
        assert_eq!((name.as_str(), input["content"].as_str()), ("Write", Some("oi")));
        let shell = json!({ "kind": "execute", "title": "`ls -a`" });
        assert_eq!(tool(&shell).1["command"], "ls -a");
    }

    #[test]
    fn offers_only_the_efforts_a_model_has() {
        let model = parse_model(&json!({ "value": "k", "name": "K", "configOptions": [
            { "id": "thinking", "options": [{ "value": "false" }, { "value": "true" }] },
            { "id": "reasoning", "options": [{ "value": "low" }, { "value": "high" }, { "value": "max" }] }] }))
        .unwrap();
        assert_eq!(model.efforts, vec!["low", "high", "max"]);
        assert!(parse_model(&json!({ "value": "composer", "configOptions": [] })).unwrap().efforts.is_empty());
        assert_eq!(model_id("claude-opus-5-5[context=300k,effort=medium]"), "claude-opus-5-5");
    }

    #[test]
    fn reads_the_plan_usage() {
        let period = json!({ "billingCycleEnd": "1800000000000",
            "planUsage": { "totalPercentUsed": 13.2, "autoPercentUsed": 8.0, "apiPercentUsed": 39.0 },
            "spendLimitUsage": { "pooledUsed": 17183 } });
        let u = parse_usage(&period, &json!({ "planInfo": { "planName": "Team" } }));
        assert_eq!((u.plan.as_deref(), u.resets_at, u.limits.len()), (Some("Team"), Some(1800000000), 3));
        assert_eq!((u.extra_used, u.team_used), (None, Some(171.83)));
        let only_cents = parse_usage(&json!({ "planUsage": { "limit": 2000, "includedSpend": 500 } }), &Value::Null);
        assert_eq!(only_cents.limits[0].used_percent, 25.0);
        assert!(parse_usage(&json!({}), &Value::Null).limits.is_empty());
    }

    #[test]
    fn reads_command_output() {
        let (text, failed) = output(&json!({ "status": "completed", "rawOutput": { "exitCode": 1, "stdout": "a", "stderr": "b" } }));
        assert_eq!((text.as_str(), failed), ("ab", true));
    }

    #[test]
    fn maps_answers_back_to_option_ids() {
        let params = json!({ "questions": [{ "id": "q", "prompt": "Qual?", "allowMultiple": true,
            "options": [{ "id": "1", "label": "Um, só" }, { "id": "2", "label": "Dois" }] }] });
        let ok = question_outcome(&params, Some(&json!({ "Qual?": "Um, só, Dois" })));
        assert_eq!(ok["outcome"]["answers"][0]["selectedOptionIds"], json!(["1", "2"]));
        let other = question_outcome(&params, Some(&json!({ "Qual?": "Três" })));
        assert_eq!(other["outcome"]["outcome"], "skipped");
        assert_eq!(question_outcome(&params, None)["outcome"]["outcome"], "skipped");
    }
}
