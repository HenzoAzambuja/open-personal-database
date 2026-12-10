use crate::{database::AppDatabase, repositories::database_repository};

pub fn status(db: &AppDatabase) -> Result<(String, i32), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    database_repository::status(&connection)
        .map_err(|error| format!("Falha ao consultar estado do banco: {error}"))
}
