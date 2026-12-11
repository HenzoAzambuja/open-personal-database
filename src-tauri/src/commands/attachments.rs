use tauri::State;

use crate::{
    database::AppDatabase,
    models::attachment::{Attachment, AttachmentData},
    services::attachment_service,
};

#[tauri::command]
pub fn list_note_attachments(
    db: State<'_, AppDatabase>,
    note_id: String,
) -> Result<Vec<Attachment>, String> {
    attachment_service::list(&db, &note_id)
}

#[tauri::command]
pub fn add_attachment(
    db: State<'_, AppDatabase>,
    note_id: String,
    filename: String,
    mime_type: Option<String>,
    bytes: Vec<u8>,
) -> Result<Attachment, String> {
    attachment_service::add(&db, &note_id, &filename, mime_type.as_deref(), &bytes)
}

#[tauri::command]
pub fn add_dropped_attachment(
    db: State<'_, AppDatabase>,
    note_id: String,
    source_path: String,
) -> Result<Attachment, String> {
    attachment_service::add_from_path(&db, &note_id, &source_path)
}

#[tauri::command]
pub fn get_attachment(db: State<'_, AppDatabase>, id: String) -> Result<AttachmentData, String> {
    attachment_service::read(&db, &id)
}

#[tauri::command]
pub fn delete_attachment(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    attachment_service::delete(&db, &id)
}

#[tauri::command]
pub fn get_attachment_managed_path(
    db: State<'_, AppDatabase>,
    id: String,
) -> Result<String, String> {
    attachment_service::managed_path(&db, &id)
}

#[tauri::command]
pub fn export_attachment(
    db: State<'_, AppDatabase>,
    id: String,
    destination: String,
) -> Result<(), String> {
    attachment_service::export(&db, &id, &destination)
}
