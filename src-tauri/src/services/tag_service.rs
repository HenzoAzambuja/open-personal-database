use crate::{database::AppDatabase, models::tag::Tag, repositories::tag_repository};
use uuid::Uuid;

fn valid_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("O nome da tag não pode ficar vazio.".to_string());
    }
    Ok(name.to_string())
}

pub fn list(db: &AppDatabase) -> Result<Vec<Tag>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    tag_repository::list(&connection).map_err(|error| format!("Falha ao listar tags: {error}"))
}

pub fn create(db: &AppDatabase, name: &str, color: Option<&str>) -> Result<Tag, String> {
    let name = valid_name(name)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    let id = Uuid::new_v4().to_string();
    tag_repository::create(&connection, &id, &name, color)
        .map_err(|error| format!("Falha ao criar tag (o nome pode já estar em uso): {error}"))?;
    tag_repository::list(&connection)
        .map_err(|error| format!("A tag foi criada, mas não pôde ser carregada: {error}"))?
        .into_iter()
        .find(|tag| tag.id == id)
        .ok_or_else(|| "A tag foi criada, mas não pôde ser carregada.".to_string())
}

pub fn rename(db: &AppDatabase, id: &str, name: &str) -> Result<(), String> {
    let name = valid_name(name)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !tag_repository::rename(&connection, id, &name)
        .map_err(|error| format!("Falha ao renomear tag: {error}"))?
    {
        return Err("A tag solicitada não existe.".to_string());
    }
    Ok(())
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !tag_repository::delete(&connection, id)
        .map_err(|error| format!("Falha ao excluir tag: {error}"))?
    {
        return Err("A tag solicitada não existe.".to_string());
    }
    Ok(())
}

pub fn associate(db: &AppDatabase, note_id: &str, tag_id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    tag_repository::associate(&connection, note_id, tag_id)
        .map_err(|error| format!("Não foi possível associar a tag: {error}"))
}

pub fn disassociate(db: &AppDatabase, note_id: &str, tag_id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    tag_repository::disassociate(&connection, note_id, tag_id)
        .map_err(|error| format!("Não foi possível remover a tag da nota: {error}"))?;
    Ok(())
}
