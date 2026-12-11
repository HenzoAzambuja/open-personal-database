use tauri::State;

use crate::{database::AppDatabase, models::storage::StorageInfo, services::storage_service};

#[tauri::command]
pub fn get_storage_info(db: State<'_, AppDatabase>) -> Result<StorageInfo, String> {
    storage_service::inspect(&db)
}
