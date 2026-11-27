use serde::{ser::SerializeStruct, Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Limite de {0} Claudes atingido")]
    AgentLimitReached(usize),
    #[error("Claude não encontrado")]
    AgentNotFound,
    #[error("A pasta não existe: {0}")]
    InvalidFolder(String),
    #[error("Não consegui iniciar o claude: {0}")]
    SpawnFailed(String),
    #[error("O Claude não está mais rodando")]
    AgentGone,
    #[error("{0}")]
    Voice(String),
    #[error("{0}")]
    Computer(String),
}

impl AppError {
    fn kind(&self) -> &'static str {
        match self {
            Self::AgentLimitReached(_) => "agentLimitReached",
            Self::AgentNotFound => "agentNotFound",
            Self::InvalidFolder(_) => "invalidFolder",
            Self::SpawnFailed(_) => "spawnFailed",
            Self::AgentGone => "agentGone",
            Self::Voice(_) => "voice",
            Self::Computer(_) => "computer",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut st = s.serialize_struct("AppError", 2)?;
        st.serialize_field("kind", self.kind())?;
        st.serialize_field("message", &self.to_string())?;
        st.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;
