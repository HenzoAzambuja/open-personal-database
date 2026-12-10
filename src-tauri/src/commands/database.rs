use serde::Serialize;
use tauri::State;

use crate::{database::AppDatabase, services::database_service};

#[derive(Serialize)]
pub struct DatabaseStatus {
    pub database_path: String,
    pub sqlite_version: String,
    pub schema_version: i32,
}

#[tauri::command]
pub fn get_database_status(db: State<'_, AppDatabase>) -> Result<DatabaseStatus, String> {
    let (sqlite_version, schema_version) = database_service::status(&db)?;

    Ok(DatabaseStatus {
        database_path: db.path.to_string_lossy().to_string(),
        sqlite_version,
        schema_version,
    })
}
