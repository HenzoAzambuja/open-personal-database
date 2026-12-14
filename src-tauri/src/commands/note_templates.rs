use tauri::State;

use crate::{
    database::AppDatabase,
    models::note_template::{NoteTemplate, NoteTemplateInput},
    services::note_template_service,
};

#[tauri::command]
pub fn list_note_templates(db: State<'_, AppDatabase>) -> Result<Vec<NoteTemplate>, String> {
    note_template_service::list(&db)
}

#[tauri::command]
pub fn create_note_template(
    db: State<'_, AppDatabase>,
    input: NoteTemplateInput,
) -> Result<NoteTemplate, String> {
    note_template_service::create(&db, input)
}

#[tauri::command]
pub fn update_note_template(
    db: State<'_, AppDatabase>,
    id: String,
    input: NoteTemplateInput,
) -> Result<NoteTemplate, String> {
    note_template_service::update(&db, &id, input)
}

#[tauri::command]
pub fn delete_note_template(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    note_template_service::delete(&db, &id)
}
