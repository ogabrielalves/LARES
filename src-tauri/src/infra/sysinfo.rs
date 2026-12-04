//! O que tem neste computador: sistema, processador, memória e placas de vídeo.
//! Serve de base para as recomendações da aba Componentes. Só lê, não muda nada.
#![cfg_attr(not(windows), allow(dead_code))]

use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use tokio::process::Command;

#[cfg(windows)]
use crate::config::hide_console;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Vendor {
    Amd,
    Nvidia,
    Intel,
    Other,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub vendor: Vendor,
    pub vram_gb: Option<f64>,
    /// Versão do driver como o fabricante chama (ex.: Adrenalin 25.x, NVIDIA 560.94).
    pub driver: Option<String>,
    /// Data do driver (AAAA-MM-DD).
    pub driver_date: Option<String>,
    /// Driver com mais de um ano.
    pub driver_old: bool,
    /// Placa dedicada (AMD ou NVIDIA com memória própria) que vale a pena usar para a voz.
    pub discrete: bool,
}

fn is_discrete(vendor: &Vendor, vram_gb: Option<f64>) -> bool {
    matches!(vendor, Vendor::Amd | Vendor::Nvidia) && vram_gb.unwrap_or(0.0) >= 3.5
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Machine {
    pub os: Option<String>,
    pub cpu: Option<String>,
    pub ram_gb: Option<u32>,
    pub gpus: Vec<Gpu>,
}

fn vendor_from_id(id: &str) -> Vendor {
    let id = id.to_uppercase();
    if id.contains("VEN_1002") || id.contains("1002:") {
        Vendor::Amd
    } else if id.contains("VEN_10DE") || id.contains("10DE:") {
        Vendor::Nvidia
    } else if id.contains("VEN_8086") || id.contains("8086:") {
        Vendor::Intel
    } else {
        Vendor::Other
    }
}

/// "Intel(R) Core(TM) i5-13400F CPU @ 2.50GHz" -> "Intel Core i5-13400F".
fn clean_cpu(name: &str) -> String {
    let mut s = name.replace("(R)", "").replace("(TM)", "").replace("(tm)", "");
    if let Some(i) = s.find(" @") {
        s.truncate(i);
    }
    let words: Vec<&str> = s
        .split_whitespace()
        .filter(|w| !matches!(*w, "CPU" | "Processor"))
        .filter(|w| !(w.ends_with("th") || w.ends_with("nd") || w.ends_with("rd") || w.ends_with("st")) || !w.chars().next().is_some_and(|c| c.is_ascii_digit()))
        .filter(|w| *w != "Gen")
        .collect();
    words.join(" ")
}

/// NVIDIA no Windows: "32.0.15.6094" -> "560.94" (últimos 5 dígitos).
fn nvidia_driver(win_version: &str) -> Option<String> {
    let digits: String = win_version.split('.').skip(2).collect::<Vec<_>>().join("");
    if digits.len() < 5 {
        return None;
    }
    let last = &digits[digits.len() - 5..];
    Some(format!("{}.{}", &last[..3], &last[3..]))
}

/// Dias desde 1970 de uma data (algoritmo de Howard Hinnant).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// "MM-DD-AAAA" (registro do Windows) -> (AAAA-MM-DD, tem mais de um ano).
fn parse_driver_date(raw: &str, today_days: i64) -> Option<(String, bool)> {
    let p: Vec<i64> = raw.split(['-', '/']).filter_map(|x| x.trim().parse().ok()).collect();
    let (m, d, y) = match p[..] {
        [m, d, y] if y > 1990 => (m, d, y),
        _ => return None,
    };
    let old = today_days - days_from_civil(y, m, d) > 365;
    Some((format!("{y:04}-{m:02}-{d:02}"), old))
}

fn today_days() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| (d.as_secs() / 86_400) as i64)
        .unwrap_or(0)
}

fn round_gb(bytes: f64) -> f64 {
    (bytes / 1_073_741_824.0 * 2.0).round() / 2.0
}

#[cfg(windows)]
const PS_SCRIPT: &str = r#"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$os = (Get-CimInstance Win32_OperatingSystem).Caption
$cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
$ram = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
$present = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name })
$gpus = @()
Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object {
  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
  if ($p.DriverDesc -and ($present -contains $p.DriverDesc)) {
    $m = $p.'HardwareInformation.qwMemorySize'
    if (-not $m) { $m = $p.'HardwareInformation.MemorySize'; if ($m -is [byte[]]) { $m = [BitConverter]::ToUInt32($m, 0) } }
    $gpus += [pscustomobject]@{ name = $p.DriverDesc; id = [string]$p.MatchingDeviceId; mem = [double]$m;
      ver = [string]$p.DriverVersion; radeon = [string]$p.RadeonSoftwareVersion; date = [string]$p.DriverDate }
  }
}
[pscustomobject]@{ os = $os; cpu = $cpu; ram = [double]$ram; gpus = $gpus } | ConvertTo-Json -Compress -Depth 4
"#;

#[cfg(windows)]
pub async fn machine() -> Machine {
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", PS_SCRIPT])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    hide_console(&mut cmd);
    let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(30), cmd.output()).await else {
        return Machine::default();
    };
    parse_windows(&String::from_utf8_lossy(&out.stdout), today_days())
}

fn parse_windows(json: &str, today: i64) -> Machine {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(json.trim().trim_start_matches('\u{feff}')) else {
        return Machine::default();
    };
    let s = |x: &serde_json::Value| x.as_str().map(str::trim).filter(|t| !t.is_empty()).map(str::to_string);
    // Um item vira objeto, vários viram lista.
    let list = match &v["gpus"] {
        serde_json::Value::Array(a) => a.clone(),
        o @ serde_json::Value::Object(_) => vec![o.clone()],
        _ => vec![],
    };
    let mut gpus: Vec<Gpu> = Vec::new();
    for g in list {
        let Some(name) = s(&g["name"]) else { continue };
        if name.contains("Microsoft Basic") || gpus.iter().any(|x| x.name == name) {
            continue;
        }
        let vendor = vendor_from_id(&s(&g["id"]).unwrap_or_default());
        let mem = g["mem"].as_f64().unwrap_or(0.0);
        let ver = s(&g["ver"]);
        let driver = match vendor {
            Vendor::Amd => s(&g["radeon"]).or(ver),
            Vendor::Nvidia => ver.as_deref().and_then(nvidia_driver).or(ver),
            _ => ver,
        };
        let date = s(&g["date"]).and_then(|d| parse_driver_date(&d, today));
        gpus.push(Gpu {
            name,
            vendor,
            vram_gb: (mem > 0.0).then(|| round_gb(mem)),
            driver,
            driver_date: date.as_ref().map(|d| d.0.clone()),
            driver_old: date.is_some_and(|d| d.1),
            discrete: false,
        });
    }
    for g in &mut gpus {
        g.discrete = is_discrete(&g.vendor, g.vram_gb);
    }
    Machine {
        os: s(&v["os"]).map(|o| o.trim_start_matches("Microsoft ").to_string()),
        cpu: s(&v["cpu"]).map(|c| clean_cpu(&c)),
        ram_gb: v["ram"].as_f64().filter(|r| *r > 0.0).map(|r| round_gb(r).round() as u32),
        gpus,
    }
}

#[cfg(not(windows))]
pub async fn machine() -> Machine {
    let read = |p: &str| std::fs::read_to_string(p).unwrap_or_default();
    let os = read("/etc/os-release")
        .lines()
        .find_map(|l| l.strip_prefix("PRETTY_NAME="))
        .map(|v| v.trim_matches('"').to_string());
    let cpu = read("/proc/cpuinfo")
        .lines()
        .find_map(|l| l.strip_prefix("model name").and_then(|r| r.split_once(':')).map(|(_, v)| clean_cpu(v.trim())));
    let ram_gb = read("/proc/meminfo")
        .lines()
        .find_map(|l| l.strip_prefix("MemTotal:"))
        .and_then(|v| v.trim().trim_end_matches("kB").trim().parse::<f64>().ok())
        .map(|kb| round_gb(kb * 1024.0).round() as u32);
    let mut gpus = Vec::new();
    // Placas pelo sysfs (fornecedor) + nome pelo lspci, se existir.
    let lspci = {
        let mut cmd = Command::new("lspci");
        cmd.args(["-mm", "-nn"]).stdout(Stdio::piped()).stderr(Stdio::null());
        match tokio::time::timeout(Duration::from_secs(10), cmd.output()).await {
            Ok(Ok(o)) => String::from_utf8_lossy(&o.stdout).to_string(),
            _ => String::new(),
        }
    };
    for line in lspci.lines().filter(|l| l.contains("VGA compatible") || l.contains("3D controller") || l.contains("Display controller")) {
        let fields: Vec<&str> = line.split('"').filter(|f| !f.trim().is_empty()).collect();
        let vendor_field = fields.get(2).copied().unwrap_or("");
        let device = fields.get(3).copied().unwrap_or("");
        let vendor = if vendor_field.contains("[1002]") {
            Vendor::Amd
        } else if vendor_field.contains("[10de]") {
            Vendor::Nvidia
        } else if vendor_field.contains("[8086]") {
            Vendor::Intel
        } else {
            Vendor::Other
        };
        let strip = |s: &str| s.split(" [").next().unwrap_or(s).trim().to_string();
        let name = format!("{} {}", strip(vendor_field), strip(device)).trim().to_string();
        gpus.push(Gpu { name, vendor, vram_gb: None, driver: None, driver_date: None, driver_old: false, discrete: false });
    }
    // Memória das AMD pelo amdgpu.
    if let Ok(cards) = std::fs::read_dir("/sys/class/drm") {
        let amd_vram: Vec<f64> = cards
            .flatten()
            .filter_map(|c| std::fs::read_to_string(c.path().join("device").join("mem_info_vram_total")).ok())
            .filter_map(|v| v.trim().parse::<f64>().ok())
            .collect();
        for (g, v) in gpus.iter_mut().filter(|g| g.vendor == Vendor::Amd).zip(amd_vram) {
            g.vram_gb = Some(round_gb(v));
        }
    }
    // NVIDIA pelo nvidia-smi.
    if gpus.iter().any(|g| g.vendor == Vendor::Nvidia) {
        let mut cmd = Command::new("nvidia-smi");
        cmd.args(["--query-gpu=memory.total,driver_version", "--format=csv,noheader,nounits"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        if let Ok(Ok(o)) = tokio::time::timeout(Duration::from_secs(10), cmd.output()).await {
            let text = String::from_utf8_lossy(&o.stdout).to_string();
            for (g, l) in gpus.iter_mut().filter(|g| g.vendor == Vendor::Nvidia).zip(text.lines()) {
                let mut parts = l.split(',').map(str::trim);
                g.vram_gb = parts.next().and_then(|m| m.parse::<f64>().ok()).map(|mib| round_gb(mib * 1_048_576.0));
                g.driver = parts.next().map(str::to_string);
            }
        }
    }
    for g in &mut gpus {
        g.discrete = is_discrete(&g.vendor, g.vram_gb);
    }
    Machine { os, cpu, ram_gb, gpus }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_cpu_names() {
        assert_eq!(clean_cpu("13th Gen Intel(R) Core(TM) i5-13400F"), "Intel Core i5-13400F");
        assert_eq!(clean_cpu("AMD Ryzen 7 5800X 8-Core Processor"), "AMD Ryzen 7 5800X 8-Core");
        assert_eq!(clean_cpu("Intel(R) Core(TM) i7-8700 CPU @ 3.20GHz"), "Intel Core i7-8700");
    }

    #[test]
    fn nvidia_driver_version() {
        assert_eq!(nvidia_driver("32.0.15.6094").as_deref(), Some("560.94"));
        assert_eq!(nvidia_driver("31.0.15.3623").as_deref(), Some("536.23"));
    }

    #[test]
    fn driver_age() {
        let today = days_from_civil(2026, 11, 27);
        assert_eq!(parse_driver_date("11-18-2026", today), Some(("2026-11-18".into(), false)));
        assert_eq!(parse_driver_date("3-1-2024", today), Some(("2024-03-01".into(), true)));
        assert_eq!(parse_driver_date("lixo", today), None);
    }

    #[test]
    fn parses_windows_report() {
        let json = r#"{"os":"Microsoft Windows 11 Pro","cpu":"13th Gen Intel(R) Core(TM) i5-13400F","ram":34190303232,
            "gpus":{"name":"AMD Radeon RX 7600","id":"PCI\\VEN_1002&DEV_7480","mem":8573157376,"ver":"32.0.32029.2010","radeon":"26.11.2","date":"11-18-2026"}}"#;
        let m = parse_windows(json, days_from_civil(2026, 11, 27));
        assert_eq!(m.os.as_deref(), Some("Windows 11 Pro"));
        assert_eq!(m.cpu.as_deref(), Some("Intel Core i5-13400F"));
        assert_eq!(m.ram_gb, Some(32));
        let g = &m.gpus[0];
        assert_eq!(g.vendor, Vendor::Amd);
        assert_eq!(g.vram_gb, Some(8.0));
        assert_eq!(g.driver.as_deref(), Some("26.11.2"));
        assert!(g.discrete);
        assert!(!g.driver_old);
    }
}
