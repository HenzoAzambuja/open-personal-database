use time::{Date, format_description};
use uuid::Uuid;

use crate::{
    database::AppDatabase,
    models::task::{DashboardData, Task},
    repositories::{project_repository, task_repository},
    services::project_service,
};

const TASK_STATUSES: [&str; 3] = ["todo", "in_progress", "done"];
const TASK_PRIORITIES: [&str; 3] = ["low", "medium", "high"];
const RECENT_DONE_LIMIT: i64 = 10;
const RECENT_ACTIVITIES_LIMIT: i64 = 12;

fn validate_title(title: &str) -> Result<String, String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("O título da tarefa não pode ficar vazio.".to_string());
    }
    Ok(trimmed.to_string())
}

fn validate_status(status: &str) -> Result<(), String> {
    if !TASK_STATUSES.contains(&status) {
        return Err("Status inválido. Use todo, in_progress ou done.".to_string());
    }
    Ok(())
}

fn validate_priority(priority: &str) -> Result<(), String> {
    if !TASK_PRIORITIES.contains(&priority) {
        return Err("Prioridade inválida. Use low, medium ou high.".to_string());
    }
    Ok(())
}

fn normalize_description(description: Option<&str>) -> Option<String> {
    description
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn normalize_due_date(due_date: Option<&str>) -> Result<Option<String>, String> {
    let Some(raw) = due_date.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    let format = format_description::parse_borrowed::<2>("[year]-[month]-[day]")
        .map_err(|error| format!("Falha interna ao validar data: {error}"))?;
    Date::parse(raw, &format)
        .map_err(|_| "Data limite inválida. Use o formato YYYY-MM-DD.".to_string())?;
    Ok(Some(raw.to_string()))
}

pub fn create(
    db: &AppDatabase,
    project_id: &str,
    title: &str,
    description: Option<&str>,
    status: &str,
    priority: &str,
    due_date: Option<&str>,
) -> Result<Task, String> {
    let title = validate_title(title)?;
    validate_status(status)?;
    validate_priority(priority)?;
    let description = normalize_description(description);
    let due_date = normalize_due_date(due_date)?;

    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !project_repository::exists(&connection, project_id)
        .map_err(|error| format!("Falha ao validar projeto da tarefa: {error}"))?
    {
        return Err("O projeto informado para a tarefa não existe.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    task_repository::create(
        &connection,
        &id,
        project_id,
        &title,
        description.as_deref(),
        status,
        priority,
        due_date.as_deref(),
    )
    .map_err(|error| format!("Falha ao criar tarefa: {error}"))?;

    task_repository::get(&connection, &id)
        .map_err(|error| format!("A tarefa foi criada, mas não pôde ser carregada: {error}"))?
        .ok_or_else(|| "A tarefa foi criada, mas não pôde ser carregada.".to_string())
}

pub fn get(db: &AppDatabase, id: &str) -> Result<Task, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    task_repository::get(&connection, id)
        .map_err(|error| format!("Falha ao carregar tarefa: {error}"))?
        .ok_or_else(|| "A tarefa solicitada não existe.".to_string())
}

pub fn list_all(db: &AppDatabase) -> Result<Vec<Task>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    task_repository::list_all(&connection)
        .map_err(|error| format!("Falha ao listar tarefas: {error}"))
}

pub fn list_by_project(db: &AppDatabase, project_id: &str) -> Result<Vec<Task>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !project_repository::exists(&connection, project_id)
        .map_err(|error| format!("Falha ao validar projeto: {error}"))?
    {
        return Err("O projeto solicitado não existe.".to_string());
    }
    task_repository::list_by_project(&connection, project_id)
        .map_err(|error| format!("Falha ao listar tarefas do projeto: {error}"))
}

pub fn update(
    db: &AppDatabase,
    id: &str,
    title: &str,
    description: Option<&str>,
    status: &str,
    priority: &str,
    due_date: Option<&str>,
) -> Result<Task, String> {
    let title = validate_title(title)?;
    validate_status(status)?;
    validate_priority(priority)?;
    let description = normalize_description(description);
    let due_date = normalize_due_date(due_date)?;

    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !task_repository::update(
        &connection,
        id,
        &title,
        description.as_deref(),
        status,
        priority,
        due_date.as_deref(),
    )
    .map_err(|error| format!("Falha ao atualizar tarefa: {error}"))?
    {
        return Err("A tarefa solicitada não existe.".to_string());
    }

    task_repository::get(&connection, id)
        .map_err(|error| format!("A tarefa foi atualizada, mas não pôde ser carregada: {error}"))?
        .ok_or_else(|| "A tarefa foi atualizada, mas não pôde ser carregada.".to_string())
}

pub fn update_status(db: &AppDatabase, id: &str, status: &str) -> Result<Task, String> {
    validate_status(status)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !task_repository::update_status(&connection, id, status)
        .map_err(|error| format!("Falha ao atualizar status da tarefa: {error}"))?
    {
        return Err("A tarefa solicitada não existe.".to_string());
    }

    task_repository::get(&connection, id)
        .map_err(|error| format!("A tarefa foi atualizada, mas não pôde ser carregada: {error}"))?
        .ok_or_else(|| "A tarefa foi atualizada, mas não pôde ser carregada.".to_string())
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !task_repository::delete(&connection, id)
        .map_err(|error| format!("Falha ao excluir tarefa: {error}"))?
    {
        return Err("A tarefa solicitada não existe.".to_string());
    }
    Ok(())
}

pub fn get_dashboard_data(db: &AppDatabase) -> Result<DashboardData, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    let stats = task_repository::dashboard_stats(&connection)
        .map_err(|error| format!("Falha ao consultar resumo do dashboard: {error}"))?;
    let active_projects = project_repository::list_summaries(&connection)
        .map_err(|error| format!("Falha ao carregar projetos em destaque: {error}"))?
        .into_iter()
        .filter(|project| project.status == "active")
        .map(project_service::with_calculated_progress)
        .collect();
    let todo_tasks = task_repository::list_by_status(&connection, "todo", None)
        .map_err(|error| format!("Falha ao carregar tarefas pendentes: {error}"))?;
    let in_progress_tasks = task_repository::list_by_status(&connection, "in_progress", None)
        .map_err(|error| format!("Falha ao carregar tarefas em andamento: {error}"))?;
    let overdue_tasks = task_repository::list_overdue(&connection)
        .map_err(|error| format!("Falha ao carregar tarefas atrasadas: {error}"))?;
    let recent_done_tasks =
        task_repository::list_by_status(&connection, "done", Some(RECENT_DONE_LIMIT))
            .map_err(|error| format!("Falha ao carregar tarefas concluídas: {error}"))?;
    let recent_activities =
        task_repository::recent_activities(&connection, RECENT_ACTIVITIES_LIMIT)
            .map_err(|error| format!("Falha ao carregar atividades recentes: {error}"))?;

    Ok(DashboardData {
        stats,
        active_projects,
        todo_tasks,
        in_progress_tasks,
        overdue_tasks,
        recent_done_tasks,
        recent_activities,
    })
}

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::Mutex};

    use rusqlite::Connection;
    use time::{Duration, OffsetDateTime, format_description};

    use super::{
        create, delete, get, get_dashboard_data, list_all, list_by_project, update, update_status,
    };
    use crate::{
        database::AppDatabase,
        repositories::note_repository,
        services::{note_service, project_service},
    };

    fn test_db() -> AppDatabase {
        let mut connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: PathBuf::new(),
        }
    }

    fn local_date_offset(days: i64) -> String {
        let target = OffsetDateTime::now_utc().date() + Duration::days(days);
        let format =
            format_description::parse_borrowed::<2>("[year]-[month]-[day]").expect("date format");
        target.format(&format).expect("format date")
    }

    #[test]
    fn task_crud_validation_and_completed_at_transitions() {
        let db = test_db();
        let project = project_service::create(&db, "Projeto Alpha", Some("Descrição"), "active")
            .expect("create project");

        assert!(create(&db, &project.id, "   ", None, "todo", "medium", None).is_err());
        assert!(create(&db, "inexistente", "Tarefa", None, "todo", "medium", None).is_err());
        assert!(create(&db, &project.id, "Tarefa", None, "invalid", "medium", None).is_err());
        assert!(create(&db, &project.id, "Tarefa", None, "todo", "urgent", None).is_err());
        assert!(
            create(
                &db,
                &project.id,
                "Tarefa",
                None,
                "todo",
                "low",
                Some("2026-99-99")
            )
            .is_err()
        );

        let created = create(
            &db,
            &project.id,
            "  Configurar SQLite  ",
            Some("  Criar schema  "),
            "todo",
            "high",
            Some("2030-05-15"),
        )
        .expect("create task");
        assert_eq!(created.title, "Configurar SQLite");
        assert_eq!(created.description.as_deref(), Some("Criar schema"));
        assert_eq!(created.status, "todo");
        assert_eq!(created.priority, "high");
        assert_eq!(created.due_date.as_deref(), Some("2030-05-15"));
        assert!(created.completed_at.is_none());

        let loaded = get(&db, &created.id).expect("get task");
        assert_eq!(loaded.project_name, "Projeto Alpha");

        let by_project = list_by_project(&db, &project.id).expect("list project tasks");
        assert_eq!(by_project.len(), 1);
        assert_eq!(list_all(&db).expect("list all tasks").len(), 1);

        let done = update_status(&db, &created.id, "done").expect("complete task");
        assert_eq!(done.status, "done");
        assert!(done.completed_at.is_some());

        let edited_done = update(
            &db,
            &created.id,
            "Configurar SQLite v2",
            None,
            "done",
            "low",
            None,
        )
        .expect("edit done task and clear due date");
        assert_eq!(edited_done.title, "Configurar SQLite v2");
        assert!(edited_done.description.is_none());
        assert_eq!(edited_done.priority, "low");
        assert!(edited_done.due_date.is_none());
        assert_eq!(edited_done.completed_at, done.completed_at);

        let reopened = update_status(&db, &created.id, "in_progress").expect("reopen task");
        assert_eq!(reopened.status, "in_progress");
        assert!(reopened.completed_at.is_none());

        delete(&db, &created.id).expect("delete task");
        assert!(
            list_by_project(&db, &project.id)
                .expect("empty tasks")
                .is_empty()
        );
        assert_eq!(
            project_service::list(&db).expect("project remains").len(),
            1
        );
    }

    #[test]
    fn project_progress_and_dashboard_stats_reflect_task_statuses() {
        let db = test_db();
        let project = project_service::create(&db, "Projeto Progresso", None, "active")
            .expect("create project");

        let empty_summary = project_service::get_summary(&db, &project.id).expect("empty summary");
        assert_eq!(empty_summary.total_tasks, 0);
        assert_eq!(empty_summary.completed_tasks, 0);
        assert_eq!(empty_summary.progress_percent, 0.0);

        let task_a =
            create(&db, &project.id, "T1", None, "todo", "medium", None).expect("create t1");
        let task_b =
            create(&db, &project.id, "T2", None, "in_progress", "high", None).expect("create t2");

        let pending_summary =
            project_service::get_summary(&db, &project.id).expect("pending summary");
        assert_eq!(pending_summary.progress_percent, 0.0);

        update_status(&db, &task_a.id, "done").expect("complete t1");
        let half_summary = project_service::get_summary(&db, &project.id).expect("half summary");
        assert_eq!(half_summary.total_tasks, 2);
        assert_eq!(half_summary.completed_tasks, 1);
        assert_eq!(half_summary.progress_percent, 50.0);

        update_status(&db, &task_b.id, "done").expect("complete t2");
        let full_summary = project_service::get_summary(&db, &project.id).expect("full summary");
        assert_eq!(full_summary.completed_tasks, 2);
        assert_eq!(full_summary.progress_percent, 100.0);
        assert_eq!(full_summary.status, "active");

        let dashboard = get_dashboard_data(&db).expect("dashboard data");
        assert_eq!(dashboard.stats.total_projects, 1);
        assert_eq!(dashboard.stats.active_projects, 1);
        assert_eq!(dashboard.stats.done_tasks, 2);
        assert_eq!(dashboard.recent_done_tasks.len(), 2);
        assert!(!dashboard.recent_activities.is_empty());
    }

    #[test]
    fn overdue_detection_excludes_future_and_completed_tasks() {
        let db = test_db();
        let project =
            project_service::create(&db, "Prazos", None, "active").expect("create project");
        let yesterday = local_date_offset(-2);
        let tomorrow = local_date_offset(2);

        let overdue = create(
            &db,
            &project.id,
            "Atrasada",
            None,
            "todo",
            "high",
            Some(&yesterday),
        )
        .expect("create overdue task");
        let future = create(
            &db,
            &project.id,
            "Futura",
            None,
            "in_progress",
            "medium",
            Some(&tomorrow),
        )
        .expect("create future task");
        let done_late = create(
            &db,
            &project.id,
            "Concluída depois do prazo",
            None,
            "done",
            "low",
            Some(&yesterday),
        )
        .expect("create done task with past due date");

        assert!(overdue.is_overdue);
        assert!(!future.is_overdue);
        assert!(!done_late.is_overdue);

        let dashboard = get_dashboard_data(&db).expect("dashboard");
        assert_eq!(dashboard.stats.overdue_tasks, 1);
        assert_eq!(dashboard.overdue_tasks.len(), 1);
        assert_eq!(dashboard.overdue_tasks[0].id, overdue.id);
    }

    #[test]
    fn deleting_project_cascades_tasks_without_orphans_and_preserves_notes() {
        let db = test_db();
        let project =
            project_service::create(&db, "Projeto Temporário", None, "active").expect("project");
        let note = note_service::create(&db, "Nota Vinculada", "Conteúdo", None).expect("note");
        project_service::associate(&db, &project.id, &note.id).expect("associate note");
        create(&db, &project.id, "Tarefa 1", None, "todo", "medium", None).expect("task 1");
        create(&db, &project.id, "Tarefa 2", None, "done", "low", None).expect("task 2");

        project_service::delete(&db, &project.id).expect("delete project");

        assert!(list_all(&db).expect("remaining tasks").is_empty());
        let notes = note_service::list(&db).expect("remaining notes");
        assert_eq!(notes.len(), 1);
        assert_eq!(notes[0].id, note.id);

        let connection = db.connection.lock().expect("lock db");
        let orphan_links: i64 = connection
            .query_row("SELECT COUNT(*) FROM project_notes", [], |row| row.get(0))
            .expect("count project_notes");
        assert_eq!(orphan_links, 0);
        assert!(
            note_repository::get(&connection, &note.id)
                .expect("note still exists")
                .is_some()
        );
    }
}
