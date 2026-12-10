use tauri::State;

use crate::{
    database::AppDatabase,
    models::project::{Project, ProjectSummary},
    services::project_service,
};

#[tauri::command]
pub fn list_projects(db: State<'_, AppDatabase>) -> Result<Vec<Project>, String> {
    project_service::list(&db)
}

#[tauri::command]
pub fn list_project_summaries(db: State<'_, AppDatabase>) -> Result<Vec<ProjectSummary>, String> {
    project_service::list_summaries(&db)
}

#[tauri::command]
pub fn get_project_summary(
    db: State<'_, AppDatabase>,
    id: String,
) -> Result<ProjectSummary, String> {
    project_service::get_summary(&db, &id)
}

#[tauri::command]
pub fn create_project(
    db: State<'_, AppDatabase>,
    name: String,
    description: Option<String>,
    status: String,
) -> Result<Project, String> {
    project_service::create(&db, &name, description.as_deref(), &status)
}

#[tauri::command]
pub fn update_project(
    db: State<'_, AppDatabase>,
    id: String,
    name: String,
    description: Option<String>,
    status: String,
) -> Result<(), String> {
    project_service::update(&db, &id, &name, description.as_deref(), &status)
}

#[tauri::command]
pub fn delete_project(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    project_service::delete(&db, &id)
}

#[tauri::command]
pub fn associate_note_to_project(
    db: State<'_, AppDatabase>,
    project_id: String,
    note_id: String,
) -> Result<(), String> {
    project_service::associate(&db, &project_id, &note_id)
}

#[tauri::command]
pub fn remove_note_from_project(
    db: State<'_, AppDatabase>,
    project_id: String,
    note_id: String,
) -> Result<(), String> {
    project_service::disassociate(&db, &project_id, &note_id)
}
