use tauri::{AppHandle, Manager};

use crate::{
    database::AppDatabase,
    services::backup_service::{self, BackupInfo, BackupOperationResult},
};

#[tauri::command]
pub async fn create_backup(
    app: AppHandle,
    output_path: String,
) -> Result<BackupOperationResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        backup_service::export(&db, &output_path)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de exportacao do backup: {error}"))?
}

#[tauri::command]
pub async fn inspect_backup(app: AppHandle, input_path: String) -> Result<BackupInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        backup_service::inspect(&db, &input_path)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de verificacao do backup: {error}"))?
}

#[tauri::command]
pub async fn restore_backup(
    app: AppHandle,
    input_path: String,
) -> Result<BackupOperationResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        backup_service::restore(&db, &input_path)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de restauracao do backup: {error}"))?
}
