use crate::{database::AppDatabase, models::project::Project, repositories::project_repository};
use uuid::Uuid;

const STATUSES: [&str; 4] = ["active", "paused", "completed", "archived"];

fn validate(name: &str, status: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("O nome do projeto não pode ficar vazio.".to_string());
    }
    if !STATUSES.contains(&status) {
        return Err("Status inválido. Use active, paused, completed ou archived.".to_string());
    }
    Ok(name.to_string())
}

pub fn list(db: &AppDatabase) -> Result<Vec<Project>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    project_repository::list(&connection)
        .map_err(|error| format!("Falha ao listar projetos: {error}"))
}

pub fn create(
    db: &AppDatabase,
    name: &str,
    description: Option<&str>,
    status: &str,
) -> Result<Project, String> {
    let name = validate(name, status)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    let id = Uuid::new_v4().to_string();
    project_repository::create(&connection, &id, &name, description, status)
        .map_err(|error| format!("Falha ao criar projeto: {error}"))?;
    project_repository::list(&connection)
        .map_err(|error| format!("O projeto foi criado, mas não pôde ser carregado: {error}"))?
        .into_iter()
        .find(|project| project.id == id)
        .ok_or_else(|| "O projeto foi criado, mas não pôde ser carregado.".to_string())
}

pub fn update(
    db: &AppDatabase,
    id: &str,
    name: &str,
    description: Option<&str>,
    status: &str,
) -> Result<(), String> {
    let name = validate(name, status)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !project_repository::update(&connection, id, &name, description, status)
        .map_err(|error| format!("Falha ao atualizar projeto: {error}"))?
    {
        return Err("O projeto solicitado não existe.".to_string());
    }
    Ok(())
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !project_repository::delete(&connection, id)
        .map_err(|error| format!("Falha ao excluir projeto: {error}"))?
    {
        return Err("O projeto solicitado não existe.".to_string());
    }
    Ok(())
}

pub fn associate(db: &AppDatabase, project_id: &str, note_id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    project_repository::associate(&connection, project_id, note_id)
        .map_err(|error| format!("Não foi possível associar a nota ao projeto: {error}"))
}

pub fn disassociate(db: &AppDatabase, project_id: &str, note_id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    project_repository::disassociate(&connection, project_id, note_id)
        .map_err(|error| format!("Não foi possível remover associação: {error}"))?;
    Ok(())
}
