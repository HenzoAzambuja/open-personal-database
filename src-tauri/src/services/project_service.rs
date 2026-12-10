use crate::{
    database::AppDatabase,
    models::project::{Project, ProjectSummary},
    repositories::project_repository,
};
use uuid::Uuid;

const STATUSES: [&str; 4] = ["active", "paused", "completed", "archived"];

pub fn calculate_progress(completed_tasks: i64, total_tasks: i64) -> f64 {
    if total_tasks <= 0 || completed_tasks <= 0 {
        return 0.0;
    }
    let ratio = (completed_tasks as f64 / total_tasks as f64).clamp(0.0, 1.0);
    (ratio * 1000.0).round() / 10.0
}

pub(crate) fn with_calculated_progress(mut summary: ProjectSummary) -> ProjectSummary {
    summary.progress_percent = calculate_progress(summary.completed_tasks, summary.total_tasks);
    summary
}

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

pub fn list_summaries(db: &AppDatabase) -> Result<Vec<ProjectSummary>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    Ok(project_repository::list_summaries(&connection)
        .map_err(|error| format!("Falha ao listar resumos dos projetos: {error}"))?
        .into_iter()
        .map(with_calculated_progress)
        .collect())
}

pub fn get_summary(db: &AppDatabase, id: &str) -> Result<ProjectSummary, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    project_repository::get_summary(&connection, id)
        .map_err(|error| format!("Falha ao carregar resumo do projeto: {error}"))?
        .map(with_calculated_progress)
        .ok_or_else(|| "O projeto solicitado não existe.".to_string())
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
    project_repository::get(&connection, &id)
        .map_err(|error| format!("O projeto foi criado, mas não pôde ser carregado: {error}"))?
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
