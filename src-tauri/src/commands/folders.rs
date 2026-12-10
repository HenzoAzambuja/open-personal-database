use tauri::State;

use crate::{database::AppDatabase, models::folder::Folder, services::folder_service};

#[tauri::command]
pub fn list_folders(db: State<'_, AppDatabase>) -> Result<Vec<Folder>, String> {
    folder_service::list(&db)
}

#[tauri::command]
pub fn create_folder(
    db: State<'_, AppDatabase>,
    name: String,
    parent_id: Option<String>,
) -> Result<Folder, String> {
    folder_service::create(&db, &name, parent_id.as_deref())
}

#[tauri::command]
pub fn rename_folder(db: State<'_, AppDatabase>, id: String, name: String) -> Result<(), String> {
    folder_service::rename(&db, &id, &name)
}

#[tauri::command]
pub fn delete_folder(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    folder_service::delete(&db, &id)
}
