use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct BackupManifest {
    pub(crate) format_version: u32,
    pub(crate) created_at: String,
    pub(crate) application_version: String,
    pub(crate) database_schema_version: i32,
    pub(crate) attachment_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupInfo {
    pub format_version: u32,
    pub created_at: String,
    pub application_version: String,
    pub database_schema_version: i32,
    pub attachment_count: usize,
    pub archive_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupOperationResult {
    pub completed_at: String,
    pub attachment_count: usize,
    pub backup_path: String,
    pub safety_backup_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedBackup {
    pub file_name: String,
    pub size_bytes: u64,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupDeletionFailure {
    pub file_name: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupDeletionResult {
    pub deleted_count: usize,
    pub failures: Vec<BackupDeletionFailure>,
}
