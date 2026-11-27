//! Gasto da DeepSeek medido pelo saldo da conta.
//!
//! A API da DeepSeek só informa o saldo (`/user/balance`), não o gasto. Então guardamos o último
//! saldo visto e somamos cada queda no dia (e no modelo do agente que acabou de responder, quando
//! se sabe). Recargas (saldo subindo) não contam como gasto. Fica em `deepseek_usage.json`.

use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use super::deepseek::{self, Balance, MODELS};
use crate::error::{AppError, AppResult};

/// Chave usada quando a queda não pode ser ligada a um modelo.
const OTHER: &str = "outros";

static LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Default, Serialize, Deserialize)]
struct Ledger {
    /// Último saldo visto (na moeda `currency`).
    last: Option<f64>,
    #[serde(default)]
    currency: String,
    /// dia (AAAA-MM-DD) -> modelo -> gasto.
    #[serde(default)]
    days: BTreeMap<String, BTreeMap<String, f64>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelSpend {
    pub id: String,
    pub name: String,
    pub value: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub balance: Balance,
    pub spent_month: f64,
    pub spent_today: f64,
    pub by_model: Vec<ModelSpend>,
    /// Primeiro dia com medição (None: ainda nada medido).
    pub since: Option<String>,
}

fn path() -> std::path::PathBuf {
    crate::config::data_dir().join("deepseek_usage.json")
}

fn load() -> Ledger {
    std::fs::read_to_string(path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn save(l: &Ledger) {
    if let Some(dir) = path().parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(s) = serde_json::to_string(l) {
        let _ = std::fs::write(path(), s);
    }
}

fn valid_day(day: &str) -> AppResult<()> {
    let b = day.as_bytes();
    let ok = b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
    if ok {
        Ok(())
    } else {
        Err(AppError::Computer("Data inválida.".into()))
    }
}

/// Aplica um saldo novo ao registro: quedas viram gasto no dia/modelo. Devolve a queda registrada.
fn apply(l: &mut Ledger, total: f64, currency: &str, model: Option<&str>, day: &str) -> f64 {
    let mut spent = 0.0;
    if l.currency == currency {
        if let Some(last) = l.last {
            let drop = last - total;
            if drop > 0.000_001 {
                let key = model.and_then(deepseek::valid_model).unwrap_or(OTHER).to_string();
                *l.days.entry(day.to_string()).or_default().entry(key).or_default() += drop;
                spent = drop;
            }
        }
    } else {
        l.currency = currency.to_string();
    }
    l.last = Some(total);
    // guarda só ~13 meses
    while l.days.len() > 400 {
        let first = l.days.keys().next().cloned();
        if let Some(k) = first {
            l.days.remove(&k);
        }
    }
    spent
}

/// Consulta o saldo e registra a variação. `model`: o agente que acabou de responder (se houver).
pub async fn record(model: Option<&str>, day: &str) -> AppResult<Balance> {
    valid_day(day)?;
    let mut b = deepseek::balance().await?;
    if let Ok(total) = b.total.parse::<f64>() {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let mut l = load();
        let spent = apply(&mut l, total, &b.currency, model, day);
        save(&l);
        if spent > 0.0 {
            b.spent = Some(spent);
        }
    }
    Ok(b)
}

/// Saldo atual + gasto do mês, do dia e por modelo.
pub async fn usage(day: &str) -> AppResult<Usage> {
    let balance = record(None, day).await?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let l = load();
    Ok(summarize(&l, balance, day))
}

fn summarize(l: &Ledger, balance: Balance, day: &str) -> Usage {
    let month = &day[..7];
    let mut per: BTreeMap<String, f64> = BTreeMap::new();
    let mut spent_month = 0.0;
    for (d, models) in &l.days {
        if !d.starts_with(month) {
            continue;
        }
        for (m, v) in models {
            *per.entry(m.clone()).or_default() += v;
            spent_month += v;
        }
    }
    let spent_today = l.days.get(day).map(|m| m.values().sum()).unwrap_or(0.0);
    let mut by_model: Vec<ModelSpend> = MODELS
        .iter()
        .map(|(id, name)| ModelSpend { id: id.to_string(), name: name.to_string(), value: per.get(*id).copied().unwrap_or(0.0) })
        .collect();
    if let Some(v) = per.get(OTHER).filter(|v| **v > 0.0) {
        by_model.push(ModelSpend { id: OTHER.into(), name: "Outros".into(), value: *v });
    }
    Usage { balance, spent_month, spent_today, by_model, since: l.days.keys().next().cloned() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drops_count_and_topups_dont() {
        let mut l = Ledger::default();
        apply(&mut l, 10.0, "USD", None, "2026-11-01");
        apply(&mut l, 9.5, "USD", Some("deepseek-flash"), "2026-11-01");
        apply(&mut l, 20.0, "USD", None, "2026-11-02"); // recarga
        apply(&mut l, 19.0, "USD", Some("deepseek-v4-pro"), "2026-11-02");
        apply(&mut l, 18.9, "USD", Some("x; rm"), "2026-10-31");
        let b = Balance { available: true, total: "18.9".into(), currency: "USD".into(), spent: None };
        let u = summarize(&l, b, "2026-11-02");
        assert!((u.spent_month - 1.5).abs() < 1e-9);
        assert!((u.spent_today - 1.0).abs() < 1e-9);
        assert!((u.by_model[0].value - 0.5).abs() < 1e-9);
        assert!((u.by_model[1].value - 1.0).abs() < 1e-9);
        assert_eq!(u.since.as_deref(), Some("2026-10-31"));
        assert!(valid_day("2026-11-02").is_ok());
        assert!(valid_day("../x").is_err());
    }
}
