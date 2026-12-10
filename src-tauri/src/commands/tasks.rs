use tauri::State;

use crate::{
    database::AppDatabase,
    models::task::{DashboardData, Task},
    services::task_service,
};

#[tauri::command]
pub fn create_task(
    db: State<'_, AppDatabase>,
    project_id: String,
    title: String,
    description: Option<String>,
    status: String,
    priority: String,
    due_date: Option<String>,
) -> Result<Task, String> {
    task_service::create(
        &db,
        &project_id,
        &title,
        description.as_deref(),
        &status,
        &priority,
        due_date.as_deref(),
    )
}

#[tauri::command]
pub fn list_tasks(db: State<'_, AppDatabase>) -> Result<Vec<Task>, String> {
    task_service::list_all(&db)
}

#[tauri::command]
pub fn list_project_tasks(
    db: State<'_, AppDatabase>,
    project_id: String,
) -> Result<Vec<Task>, String> {
    task_service::list_by_project(&db, &project_id)
}

#[tauri::command]
pub fn get_task(db: State<'_, AppDatabase>, id: String) -> Result<Task, String> {
    task_service::get(&db, &id)
}

#[tauri::command]
pub fn update_task(
    db: State<'_, AppDatabase>,
    id: String,
    title: String,
    description: Option<String>,
    status: String,
    priority: String,
    due_date: Option<String>,
) -> Result<Task, String> {
    task_service::update(
        &db,
        &id,
        &title,
        description.as_deref(),
        &status,
        &priority,
        due_date.as_deref(),
    )
}

#[tauri::command]
pub fn update_task_status(
    db: State<'_, AppDatabase>,
    id: String,
    status: String,
) -> Result<Task, String> {
    task_service::update_status(&db, &id, &status)
}

#[tauri::command]
pub fn delete_task(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    task_service::delete(&db, &id)
}

#[tauri::command]
pub fn get_dashboard_data(db: State<'_, AppDatabase>) -> Result<DashboardData, String> {
    task_service::get_dashboard_data(&db)
}
