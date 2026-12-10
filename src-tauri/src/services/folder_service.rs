use crate::{database::AppDatabase, models::folder::Folder, repositories::folder_repository};
use uuid::Uuid;

fn valid_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("O nome da pasta não pode ficar vazio.".to_string());
    }
    Ok(name.to_string())
}

pub fn list(db: &AppDatabase) -> Result<Vec<Folder>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    folder_repository::list(&connection).map_err(|error| format!("Falha ao listar pastas: {error}"))
}

pub fn create(db: &AppDatabase, name: &str, parent_id: Option<&str>) -> Result<Folder, String> {
    let name = valid_name(name)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if let Some(parent_id) = parent_id {
        if !folder_repository::exists(&connection, parent_id)
            .map_err(|error| format!("Falha ao validar pasta pai: {error}"))?
        {
            return Err("A pasta pai selecionada não existe.".to_string());
        }
    }
    let id = Uuid::new_v4().to_string();
    folder_repository::create(&connection, &id, &name, parent_id)
        .map_err(|error| format!("Falha ao criar pasta: {error}"))?;
    folder_repository::list(&connection)
        .map_err(|error| format!("A pasta foi criada, mas não pôde ser carregada: {error}"))?
        .into_iter()
        .find(|folder| folder.id == id)
        .ok_or_else(|| "A pasta foi criada, mas não pôde ser carregada.".to_string())
}

pub fn rename(db: &AppDatabase, id: &str, name: &str) -> Result<(), String> {
    let name = valid_name(name)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !folder_repository::rename(&connection, id, &name)
        .map_err(|error| format!("Falha ao renomear pasta: {error}"))?
    {
        return Err("A pasta solicitada não existe.".to_string());
    }
    Ok(())
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !folder_repository::delete(&connection, id)
        .map_err(|error| format!("Falha ao excluir pasta: {error}"))?
    {
        return Err("A pasta solicitada não existe.".to_string());
    }
    Ok(())
}
