use tauri::State;

use crate::{database::AppDatabase, models::tag::Tag, services::tag_service};

#[tauri::command]
pub fn list_tags(db: State<'_, AppDatabase>) -> Result<Vec<Tag>, String> {
    tag_service::list(&db)
}

#[tauri::command]
pub fn create_tag(
    db: State<'_, AppDatabase>,
    name: String,
    color: Option<String>,
) -> Result<Tag, String> {
    tag_service::create(&db, &name, color.as_deref())
}

#[tauri::command]
pub fn rename_tag(db: State<'_, AppDatabase>, id: String, name: String) -> Result<(), String> {
    tag_service::rename(&db, &id, &name)
}

#[tauri::command]
pub fn delete_tag(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    tag_service::delete(&db, &id)
}

#[tauri::command]
pub fn add_tag_to_note(
    db: State<'_, AppDatabase>,
    note_id: String,
    tag_id: String,
) -> Result<(), String> {
    tag_service::associate(&db, &note_id, &tag_id)
}

#[tauri::command]
pub fn remove_tag_from_note(
    db: State<'_, AppDatabase>,
    note_id: String,
    tag_id: String,
) -> Result<(), String> {
    tag_service::disassociate(&db, &note_id, &tag_id)
}
