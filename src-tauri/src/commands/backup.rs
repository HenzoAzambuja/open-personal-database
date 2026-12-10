use tauri::State;

use crate::{
    database::AppDatabase,
    services::backup_service::{self, BackupInfo, BackupOperationResult},
};

#[tauri::command]
pub fn create_backup(
    db: State<'_, AppDatabase>,
    output_path: String,
) -> Result<BackupOperationResult, String> {
    backup_service::export(&db, &output_path)
}

#[tauri::command]
pub fn inspect_backup(
    db: State<'_, AppDatabase>,
    input_path: String,
) -> Result<BackupInfo, String> {
    backup_service::inspect(&db, &input_path)
}

#[tauri::command]
pub fn restore_backup(
    db: State<'_, AppDatabase>,
    input_path: String,
) -> Result<BackupOperationResult, String> {
    backup_service::restore(&db, &input_path)
}
