use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct NoteLinkResolution {
    pub target_key: String,
    pub occurrence: i64,
    pub target_id: Option<String>,
}
