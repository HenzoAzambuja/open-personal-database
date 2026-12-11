use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageBackupSummary {
    pub directory_path: String,
    pub count: usize,
    pub size_bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub data_directory: String,
    pub database_path: String,
    pub attachment_directory: String,
    pub database_size_bytes: u64,
    pub attachment_size_bytes: u64,
    pub attachment_count: usize,
    pub attachment_record_count: usize,
    pub total_size_bytes: u64,
    pub backups: StorageBackupSummary,
    pub warnings: Vec<String>,
}
