use tauri::State;

use crate::{
    database::AppDatabase,
    models::{
        note::{Note, NoteSearchResult},
        note_link::NoteLinkResolution,
    },
    services::note_service,
};

#[tauri::command]
pub fn list_notes(db: State<'_, AppDatabase>) -> Result<Vec<Note>, String> {
    note_service::list(&db)
}

#[tauri::command]
pub fn get_note(db: State<'_, AppDatabase>, id: String) -> Result<Note, String> {
    note_service::get(&db, &id)
}

#[tauri::command]
pub fn list_note_backlinks(db: State<'_, AppDatabase>, id: String) -> Result<Vec<Note>, String> {
    note_service::backlinks(&db, &id)
}

#[tauri::command]
pub fn list_note_link_resolutions(
    db: State<'_, AppDatabase>,
    source_note_id: String,
) -> Result<Vec<NoteLinkResolution>, String> {
    note_service::link_resolutions(&db, &source_note_id)
}

#[tauri::command]
pub fn resolve_note_title_link(
    db: State<'_, AppDatabase>,
    source_note_id: String,
    target_title: String,
    target_note_id: String,
) -> Result<(), String> {
    note_service::bind_title_link(&db, &source_note_id, &target_title, &target_note_id)
}

#[tauri::command]
pub fn list_recent_notes(db: State<'_, AppDatabase>) -> Result<Vec<Note>, String> {
    note_service::recent(&db)
}

#[tauri::command]
pub fn create_note(
    db: State<'_, AppDatabase>,
    title: String,
    content: String,
    folder_id: Option<String>,
) -> Result<Note, String> {
    note_service::create(&db, &title, &content, folder_id.as_deref())
}

#[tauri::command]
pub fn update_note(
    db: State<'_, AppDatabase>,
    id: String,
    title: String,
    content: String,
    folder_id: Option<String>,
) -> Result<Note, String> {
    note_service::update(&db, &id, &title, &content, folder_id.as_deref())
}

#[tauri::command]
pub fn delete_note(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    note_service::delete(&db, &id)
}

#[tauri::command]
pub fn list_favorite_notes(db: State<'_, AppDatabase>) -> Result<Vec<Note>, String> {
    note_service::favorites(&db)
}

#[tauri::command]
pub fn list_project_notes(
    db: State<'_, AppDatabase>,
    project_id: String,
) -> Result<Vec<Note>, String> {
    note_service::in_project(&db, &project_id)
}

#[tauri::command]
pub fn list_tag_notes(db: State<'_, AppDatabase>, tag_id: String) -> Result<Vec<Note>, String> {
    note_service::with_tag(&db, &tag_id)
}

#[tauri::command]
pub fn list_note_project_ids(
    db: State<'_, AppDatabase>,
    note_id: String,
) -> Result<Vec<String>, String> {
    note_service::project_ids(&db, &note_id)
}

#[tauri::command]
pub fn list_note_tag_ids(
    db: State<'_, AppDatabase>,
    note_id: String,
) -> Result<Vec<String>, String> {
    note_service::tag_ids(&db, &note_id)
}

#[tauri::command]
pub fn search_notes(
    db: State<'_, AppDatabase>,
    query: String,
) -> Result<Vec<NoteSearchResult>, String> {
    note_service::search(&db, &query)
}

#[tauri::command]
pub fn set_note_favorite(
    db: State<'_, AppDatabase>,
    id: String,
    favorite: bool,
) -> Result<(), String> {
    note_service::set_favorite(&db, &id, favorite)
}
