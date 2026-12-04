
use std::io::Write;
use std::path::PathBuf;

const MAX_BYTES: u64 = 2 * 1024 * 1024;
const MAX_LINE: usize = 2000;

pub fn dir() -> PathBuf {
    crate::config::data_dir().join("logs")
}

pub fn path() -> PathBuf {
    dir().join("lares.log")
}

pub fn write(source: &str, msg: impl AsRef<str>) {
    let _ = try_write("INFO", source, msg.as_ref());
}

pub fn error(source: &str, msg: impl AsRef<str>) {
    let _ = try_write("ERRO", source, msg.as_ref());
}

fn try_write(level: &str, source: &str, msg: &str) -> std::io::Result<()> {
    std::fs::create_dir_all(dir())?;
    let p = path();
    if std::fs::metadata(&p).map(|m| m.len() > MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&p, dir().join("lares.old.log"));
    }
    let mut msg: String = msg.replace(['\r', '\n'], " ⏎ ");
    if msg.len() > MAX_LINE {
        let mut cut = MAX_LINE;
        while !msg.is_char_boundary(cut) {
            cut -= 1;
        }
        msg.truncate(cut);
        msg.push('…');
    }
    let line = format!("{} [pid {}] {level} {source}: {msg}\n", now(), std::process::id());
    std::fs::OpenOptions::new().create(true).append(true).open(&p)?.write_all(line.as_bytes())
}

fn now() -> String {
    let d = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    let secs = d.as_secs();
    let (days, rest) = ((secs / 86_400) as i64, secs % 86_400);
    let (y, m, day) = civil(days);
    format!(
        "{y:04}-{m:02}-{day:02} {:02}:{:02}:{:02}.{:03}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60,
        d.subsec_millis()
    )
}

fn civil(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

pub fn args_for_log(args: &[String]) -> String {
    let mut out = Vec::with_capacity(args.len());
    let mut hide_next = false;
    for a in args {
        if hide_next {
            out.push(a.split_once(':').map(|(port, _)| format!("{port}:•••")).unwrap_or_else(|| "•••".into()));
            hide_next = false;
        } else {
            hide_next = a == crate::bridge::FLAG;
            out.push(format!("{a:?}"));
        }
    }
    out.join(" ")
}

pub fn mcp_started(source: &'static str) {
    let args: Vec<String> = std::env::args().collect();
    let exe = std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_else(|e| format!("? ({e})"));
    write(
        source,
        format!("iniciado (versão {}, exe {exe}, pasta {}) args: {}", env!("CARGO_PKG_VERSION"), cwd(), args_for_log(&args)),
    );
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        error(source, format!("PANIC: {info}"));
        prev(info);
    }));
}

#[derive(Debug, Clone, serde::Serialize, PartialEq)]
pub struct Entry {
    pub time: String,
    pub pid: u32,
    pub level: String,
    pub source: String,
    pub message: String,
}

fn parse_line(line: &str) -> Option<Entry> {
    let (time, rest) = line.split_once(" [pid ")?;
    let (pid, rest) = rest.split_once("] ")?;
    let (level, rest) = rest.split_once(' ')?;
    let (source, message) = rest.split_once(": ")?;
    Some(Entry {
        time: time.to_string(),
        pid: pid.parse().ok()?,
        level: level.to_string(),
        source: source.to_string(),
        message: message.to_string(),
    })
}

pub fn read(limit: usize) -> Vec<Entry> {
    let mut lines: Vec<Entry> = Vec::new();
    for f in [dir().join("lares.old.log"), path()] {
        if let Ok(text) = std::fs::read_to_string(f) {
            lines.extend(text.lines().filter_map(parse_line));
        }
    }
    let start = lines.len().saturating_sub(limit);
    let mut out = lines.split_off(start);
    out.reverse();
    out
}

pub fn clear() -> std::io::Result<()> {
    for f in [dir().join("lares.old.log"), path()] {
        match std::fs::remove_file(f) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
    }
    Ok(())
}

pub fn size() -> u64 {
    std::fs::read_dir(dir())
        .map(|it| it.filter_map(|e| e.ok()?.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum())
        .unwrap_or(0)
}

pub struct TracingLayer;

impl<S: tracing::Subscriber> tracing_subscriber::Layer<S> for TracingLayer {
    fn on_event(&self, event: &tracing::Event<'_>, _ctx: tracing_subscriber::layer::Context<'_, S>) {
        let level = *event.metadata().level();
        if level > tracing::Level::WARN {
            return;
        }
        struct Msg(String);
        impl tracing::field::Visit for Msg {
            fn record_debug(&mut self, field: &tracing::field::Field, value: &dyn std::fmt::Debug) {
                if !self.0.is_empty() {
                    self.0.push(' ');
                }
                if field.name() == "message" {
                    self.0.push_str(&format!("{value:?}"));
                } else {
                    self.0.push_str(&format!("{}={value:?}", field.name()));
                }
            }
        }
        let mut msg = Msg(String::new());
        event.record(&mut msg);
        let source = event.metadata().module_path().unwrap_or("app").trim_start_matches("lares_lib::");
        if level == tracing::Level::ERROR {
            error(source, msg.0);
        } else {
            let _ = try_write("AVISO", source, &msg.0);
        }
    }
}

pub fn cwd() -> String {
    std::env::current_dir().map(|p| p.display().to_string()).unwrap_or_else(|e| format!("? ({e})"))
}

pub fn claude_mcp_errors(server: &str, session: &str) -> Vec<String> {
    let Some(cache) = claude_cache_dir() else { return vec![] };
    let wanted = format!("mcp-logs-{server}");
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = std::fs::read_dir(&cache)
        .into_iter()
        .flatten()
        .flatten()
        .map(|d| d.path().join(&wanted))
        .filter(|p| p.is_dir())
        .flat_map(|d| std::fs::read_dir(d).into_iter().flatten().flatten())
        .filter_map(|f| Some((f.metadata().ok()?.modified().ok()?, f.path())))
        .collect();
    files.sort_by(|a, b| b.0.cmp(&a.0));
    let mut out = Vec::new();
    for (_, f) in files.into_iter().take(8) {
        let Ok(text) = std::fs::read_to_string(&f) else { continue };
        for line in text.lines() {
            let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else { continue };
            if !session.is_empty() && v["sessionId"].as_str().is_some_and(|s| s != session) {
                continue;
            }
            if let Some(e) = v["error"].as_str() {
                out.push(e.trim().to_string());
            }
        }
        if !out.is_empty() {
            break;
        }
    }
    out
}

fn claude_cache_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("claude-cli-nodejs").join("Cache"))
    }
    #[cfg(not(windows))]
    {
        let base = std::env::var_os("XDG_CACHE_HOME")
            .map(PathBuf::from)
            .or_else(|| Some(PathBuf::from(std::env::var_os("HOME")?).join(".cache")))?;
        Some(base.join("claude-cli-nodejs"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(civil(0), (1970, 1, 1));
        assert_eq!(civil(20_426), (2025, 12, 4));
        assert_eq!(civil(11_016), (2000, 2, 29));
    }

    #[test]
    fn parses_lines() {
        let e = parse_line("2026-12-04 17:32:28.123Z [pid 42] ERRO mcp lares: deu ruim: muito").unwrap();
        assert_eq!((e.pid, e.level.as_str(), e.source.as_str(), e.message.as_str()), (42, "ERRO", "mcp lares", "deu ruim: muito"));
        assert!(parse_line("lixo").is_none());
    }

    #[test]
    fn hides_bridge_token() {
        let args: Vec<String> = ["lares.exe", "--vault-mcp", crate::bridge::FLAG, "5050:segredo"].map(String::from).to_vec();
        let s = args_for_log(&args);
        assert!(s.contains("5050:•••"));
        assert!(!s.contains("segredo"));
    }
}
