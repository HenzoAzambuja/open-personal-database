use tauri::{AppHandle, Manager};

use crate::{
    database::AppDatabase,
    services::backup_service::{
        self, BackupDeletionResult, BackupInfo, BackupOperationResult, ManagedBackup,
    },
};

#[tauri::command]
pub async fn list_managed_backups(app: AppHandle) -> Result<Vec<ManagedBackup>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        backup_service::list_managed(&db)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de listagem de backups: {error}"))?
}

#[tauri::command]
pub async fn delete_managed_backup(app: AppHandle, file_name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        backup_service::delete_managed(&db, &file_name)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de exclusão de backup: {error}"))?
}

#[tauri::command]
pub async fn delete_all_managed_backups(app: AppHandle) -> Result<BackupDeletionResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        backup_service::delete_all_managed(&db)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de exclusão de backups: {error}"))?
}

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
