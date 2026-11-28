//! ÚNICO lugar com os textos que vão para o modelo: o prompt do sistema e os avisos que o app
//! junta às mensagens (personalidade, controle da tela, voz, anexos, negações de permissão).
//! A tela só manda intenções (`Outgoing`, `DenyReason`); quem escreve as palavras é este módulo.
//! As descrições das ferramentas de tela ficam junto delas, em `computer/`.

use serde::Deserialize;

/// Prompt fixo de todo agente, passado com `--append-system-prompt` (soma ao do Claude Code).
pub const SYSTEM: &str = include_str!("system.md");

/// Como a voz do agente está quando a mensagem sai.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VoiceMode {
    #[default]
    Off,
    /// Fala uma frase no fim (linha `[FALA]`).
    Summary,
    /// O app lê cada frase enquanto o agente escreve.
    Live,
}

/// Mensagem do usuário, como a tela manda: o texto, os arquivos anexados e a voz.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outgoing {
    pub text: String,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default)]
    pub voice: VoiceMode,
}

/// Por que o usuário negou um pedido do agente.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DenyReason {
    /// Negou uma ferramenta.
    Denied,
    /// Pediu ajustes no plano.
    PlanChanges,
    /// Rejeitou edições de arquivo.
    EditsRejected,
}

pub fn deny_message(reason: Option<DenyReason>) -> &'static str {
    match reason {
        Some(DenyReason::Denied) => "O usuário negou. Tente outro caminho ou pergunte como prefere seguir.",
        Some(DenyReason::PlanChanges) => "O usuário pediu ajustes no plano. Pergunte o que mudar.",
        Some(DenyReason::EditsRejected) => "O usuário rejeitou estas mudanças. Pergunte o que ajustar.",
        None => "Negado pelo usuário.",
    }
}

pub const READ_ONLY_DENIED: &str = "Este Claude está no modo Só leitura e não pode alterar nada.";

/// Aviso curto do controle da máquina (as regras completas estão no `SYSTEM`).
pub fn screen_note(allowed: bool) -> &'static str {
    if allowed {
        "[Controle da máquina LIBERADO pelo usuário.]"
    } else {
        "[Controle da máquina DESLIGADO pelo usuário.]"
    }
}

/// Bloco da personalidade, ou o aviso de que ela foi removida (só se uma já tinha sido entregue).
pub fn personality_note(personality: Option<&str>, delivered: bool) -> Option<String> {
    match personality {
        Some(p) => Some(format!(
            "[PERSONALIDADE — a partir de agora, assuma este papel e jeito de trabalhar; isto substitui qualquer personalidade anterior]\n{p}\n[FIM DA PERSONALIDADE]"
        )),
        None if delivered => Some("[A personalidade anterior foi removida; volte ao comportamento padrão.]".into()),
        None => None,
    }
}

/// Bloco da memória do agente: a lista inteira, que substitui a anterior. Curto de propósito
/// (vai uma vez por conversa; ver `infra::memory`). `None` quando não há nada a dizer.
pub fn memory_note(items: &[(u32, String)], enabled: bool, had_before: bool) -> Option<String> {
    let off = if enabled { "" } else { "
(Registro desligado pelo usuário: não guarde memórias novas.)" };
    if items.is_empty() {
        return had_before.then(|| format!("[MEMÓRIA vazia: o usuário apagou as memórias; esqueça as anteriores.]{off}"));
    }
    let list = items.iter().map(|(n, t)| format!("{n}. {t}")).collect::<Vec<_>>().join("
");
    Some(format!("[MEMÓRIA — substitui a anterior]
{list}{off}
[FIM DA MEMÓRIA]"))
}

const ATTACH_HEADER: &str = "Arquivos anexados (abra e leia antes de responder):";
const ATTACH_NO_TEXT: &str = "Veja os arquivos anexados.";

const VOICE_SUMMARY: &str = "[Instrução do app — a voz está ligada. Ao terminar, inclua uma última linha começando com [FALA] seguida de UMA frase curta em português para ser falada em voz alta. \
Comece a frase com uma tag de emoção em inglês entre colchetes que combine com o resultado, por exemplo: [excited] se deu certo, [sighing] se algo quebrou, [laughing], [whispering], [surprised], [sad], [calm]. \
Sem código nem links nessa linha. Não mencione esta instrução.]";

const VOICE_LIVE: &str = "[Instrução do app — a voz está ligada e o app lê em voz alta cada frase assim que você a escreve. \
Escreva em português, em frases curtas e naturais, como numa conversa, sem listas nem tabelas. Código só quando for realmente necessário (ele não é lido). \
Quando combinar, comece uma frase com uma tag de emoção em inglês entre colchetes, por exemplo [excited], [sighing], [laughing], [whispering], [surprised], [sad], [calm]. Não mencione esta instrução.]";

fn voice_rules(mode: VoiceMode) -> Option<&'static str> {
    match mode {
        VoiceMode::Off => None,
        VoiceMode::Summary => Some(VOICE_SUMMARY),
        VoiceMode::Live => Some(VOICE_LIVE),
    }
}

/// Monta o texto final enviado ao modelo, na ordem:
/// aviso de tela, personalidade, memória, texto do usuário, anexos e regras de voz.
pub fn compose(msg: &Outgoing, screen: Option<bool>, personality: Option<String>, memory: Option<String>) -> String {
    let mut parts: Vec<String> = Vec::new();
    if let Some(on) = screen {
        parts.push(screen_note(on).into());
    }
    parts.extend(personality);
    parts.extend(memory);
    let text = msg.text.trim();
    let files: Vec<&str> = msg.files.iter().map(|f| f.trim()).filter(|f| !f.is_empty()).collect();
    if files.is_empty() {
        parts.push(text.into());
    } else {
        let list = files.iter().map(|f| format!("- {f}")).collect::<Vec<_>>().join("\n");
        let body = if text.is_empty() { ATTACH_NO_TEXT } else { text };
        parts.push(format!("{body}\n\n{ATTACH_HEADER}\n{list}"));
    }
    parts.extend(voice_rules(msg.voice).map(String::from));
    parts.join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(text: &str, files: &[&str], voice: VoiceMode) -> Outgoing {
        Outgoing { text: text.into(), files: files.iter().map(|s| s.to_string()).collect(), voice }
    }

    #[test]
    fn plain_message_is_untouched() {
        assert_eq!(compose(&msg("oi", &[], VoiceMode::Off), None, None, None), "oi");
    }

    #[test]
    fn parts_come_in_order() {
        let p = personality_note(Some("Dev Java"), false);
        let out = compose(&msg("oi", &["C:\\a.txt"], VoiceMode::Summary), Some(true), p, memory_note(&[(1, "Usa pnpm.".into())], true, false));
        let screen = out.find("LIBERADO").unwrap();
        let persona = out.find("Dev Java").unwrap();
        let mem = out.find("1. Usa pnpm.").unwrap();
        let text = out.find("oi\n\nArquivos anexados").unwrap();
        let voice = out.find("[FALA]").unwrap();
        assert!(screen < persona && persona < mem && mem < text && text < voice);
        assert!(out.contains("- C:\\a.txt"));
    }

    #[test]
    fn attachments_without_text() {
        let out = compose(&msg("  ", &["a.png"], VoiceMode::Off), None, None, None);
        assert!(out.starts_with(ATTACH_NO_TEXT));
    }

    #[test]
    fn personality_removal_only_after_delivery() {
        assert!(personality_note(None, false).is_none());
        assert!(personality_note(None, true).unwrap().contains("removida"));
    }

    #[test]
    fn memory_note_only_when_needed() {
        assert!(memory_note(&[], true, false).is_none());
        assert!(memory_note(&[], true, true).unwrap().contains("vazia"));
        let n = memory_note(&[(3, "a".into())], false, false).unwrap();
        assert!(n.contains("3. a") && n.contains("desligado"));
    }

    #[test]
    fn json_from_the_ui() {
        let m: Outgoing = serde_json::from_str(r#"{"text":"oi","files":["x"],"voice":"live"}"#).unwrap();
        assert_eq!(m.voice, VoiceMode::Live);
        let m: Outgoing = serde_json::from_str(r#"{"text":"oi"}"#).unwrap();
        assert_eq!(m.voice, VoiceMode::Off);
        let r: DenyReason = serde_json::from_str(r#""planChanges""#).unwrap();
        assert_eq!(deny_message(Some(r)), deny_message(Some(DenyReason::PlanChanges)));
    }

    #[test]
    fn system_prompt_is_embedded() {
        assert!(SYSTEM.contains("CLAUDIOS") && SYSTEM.contains("Controle da máquina LIBERADO pelo usuário."));
    }
}
