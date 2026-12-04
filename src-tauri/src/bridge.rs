//! Ponte entre os agentes. Um agente (o servidor MCP `lares`, que roda noutro processo) pede ao
//! LARES para listar os outros agentes ou mandar uma mensagem a um deles. O app escuta numa porta
//! local (só `127.0.0.1`, com senha) e repassa o pedido à tela, que conhece os agentes, confere as
//! regras (existe? está pausada?) e responde. Quem entrega a mensagem ao destino é `commands::agents::bridge_reply`.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

/// Evento que leva o pedido do agente à tela.
pub const EVENT: &str = "agent://bridge";
/// Argumento do servidor MCP com `porta:senha` da ponte.
pub const FLAG: &str = "--bridge";
/// Quanto a tela tem para responder (e quanto o servidor MCP espera).
const WAIT: Duration = Duration::from_secs(20);

type Reply = (bool, String);

static ADDR: OnceLock<String> = OnceLock::new();
static PENDING: OnceLock<Mutex<HashMap<String, mpsc::Sender<Reply>>>> = OnceLock::new();

fn pending() -> &'static Mutex<HashMap<String, mpsc::Sender<Reply>>> {
    PENDING.get_or_init(Default::default)
}

/// `porta:senha`, depois que a ponte abriu.
pub fn address() -> Option<String> {
    ADDR.get().cloned()
}

static LISTENER: Mutex<Option<TcpListener>> = Mutex::new(None);

pub fn bind() {
    match TcpListener::bind("127.0.0.1:0").and_then(|l| Ok((l.local_addr()?.port(), l))) {
        Ok((port, listener)) => {
            let _ = ADDR.set(format!("{port}:{}", uuid::Uuid::new_v4().simple()));
            *LISTENER.lock().unwrap() = Some(listener);
        }
        Err(e) => crate::logfile::error("app", format!("a ponte entre agentes não abriu: {e}")),
    }
}

/// Abre a porta local e passa a repassar os pedidos dos agentes à tela.
pub fn start(app: AppHandle) {
    let Some(listener) = LISTENER.lock().unwrap().take() else { return };
    let Some(token) = ADDR.get().and_then(|a| a.split_once(':')).map(|(_, t)| t.to_string()) else { return };
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            let token = token.clone();
            std::thread::spawn(move || serve(stream, &app, &token));
        }
    });
}

fn serve(stream: TcpStream, app: &AppHandle, token: &str) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let Ok(mut out) = stream.try_clone() else { return };
    let mut line = String::new();
    if BufReader::new(stream).take(256 * 1024).read_line(&mut line).is_err() {
        return;
    }
    let reply = match serde_json::from_str::<Value>(&line) {
        Ok(v) if v["token"].as_str() == Some(token) => ask_screen(app, &v),
        _ => (false, "Pedido recusado.".to_string()),
    };
    let _ = writeln!(out, "{}", json!({ "ok": reply.0, "text": reply.1 }));
}

fn ask_screen(app: &AppHandle, v: &Value) -> Reply {
    let req_id = uuid::Uuid::new_v4().to_string();
    let (tx, rx) = mpsc::channel();
    pending().lock().unwrap().insert(req_id.clone(), tx);
    let payload = json!({
        "reqId": req_id,
        "from": v["from"], "op": v["op"], "to": v["to"], "text": v["text"], "files": v["files"], "args": v["args"],
    });
    if app.emit(EVENT, payload).is_err() {
        pending().lock().unwrap().remove(&req_id);
        return (false, "O LARES não está pronto para conversas entre agentes.".into());
    }
    let r = rx.recv_timeout(WAIT);
    pending().lock().unwrap().remove(&req_id);
    r.unwrap_or((false, "O LARES não respondeu a tempo. Tente de novo.".into()))
}

/// A tela respondeu a um pedido.
pub fn reply(req_id: &str, ok: bool, text: String) {
    if let Some(tx) = pending().lock().unwrap().remove(req_id) {
        let _ = tx.send((ok, text));
    }
}

/// Lado do servidor MCP: manda um pedido à ponte e espera a resposta.
pub fn request(address: &str, mut body: Value) -> Result<String, String> {
    let (port, token) = address.split_once(':').ok_or("Conversa entre agentes indisponível.")?;
    let port: u16 = port.parse().map_err(|_| "Conversa entre agentes indisponível.".to_string())?;
    body["token"] = json!(token);
    let mut stream = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(3))
        .map_err(|_| "O LARES não está aberto, então não dá para falar com outros agentes agora.".to_string())?;
    let _ = stream.set_read_timeout(Some(WAIT + Duration::from_secs(5)));
    writeln!(stream, "{body}").map_err(|e| e.to_string())?;
    let mut line = String::new();
    BufReader::new(stream).read_line(&mut line).map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_str(&line).map_err(|_| "Resposta inválida do LARES.".to_string())?;
    let text = v["text"].as_str().unwrap_or("").to_string();
    if v["ok"].as_bool().unwrap_or(false) { Ok(text) } else { Err(text) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Servidor de mentira que fala o protocolo: confere a senha e devolve `ok`/`text`.
    fn stub(ok: bool, text: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (s, _) = listener.accept().unwrap();
            let mut out = s.try_clone().unwrap();
            let mut line = String::new();
            BufReader::new(s).read_line(&mut line).unwrap();
            let v: Value = serde_json::from_str(&line).unwrap();
            let reply = if v["token"] == "segredo" && v["op"] == "send" && v["to"] == "Davi" { (ok, text) } else { (false, "recusado") };
            writeln!(out, "{}", json!({ "ok": reply.0, "text": reply.1 })).unwrap();
        });
        format!("{port}:segredo")
    }

    #[test]
    fn request_sends_token_and_returns_the_screen_answer() {
        let addr = stub(true, "Enviada.");
        let r = request(&addr, json!({ "from": "a", "op": "send", "to": "Davi", "text": "oi" }));
        assert_eq!(r, Ok("Enviada.".into()));
        let addr = stub(false, "Davi está desligado.");
        let r = request(&addr, json!({ "from": "a", "op": "send", "to": "Davi", "text": "oi" }));
        assert_eq!(r, Err("Davi está desligado.".into()));
    }

    #[test]
    fn reply_reaches_the_waiting_request_once() {
        let (tx, rx) = mpsc::channel();
        pending().lock().unwrap().insert("r1".into(), tx);
        reply("r1", true, "ok".into());
        assert_eq!(rx.recv().unwrap(), (true, "ok".to_string()));
        // sem ninguém esperando: ignora
        reply("r1", true, "de novo".into());
        assert!(request("lixo", json!({})).is_err());
    }
}
