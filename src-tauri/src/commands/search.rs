use tauri::State;

use crate::{
    database::AppDatabase,
    models::search::{SearchPage, SearchRequest},
    services::search_service,
};

#[tauri::command]
pub fn search_all(
    db: State<'_, AppDatabase>,
    request: SearchRequest,
) -> Result<SearchPage, String> {
    search_service::search(&db, request)
}

#[tauri::command]
pub fn rebuild_search_index(db: State<'_, AppDatabase>) -> Result<(), String> {
    search_service::rebuild(&db)
}
