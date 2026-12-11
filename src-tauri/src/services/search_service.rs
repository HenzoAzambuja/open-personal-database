use crate::{
    database::AppDatabase,
    models::search::{SearchPage, SearchRequest},
    repositories::search_repository,
};

const MAX_QUERY_LENGTH: usize = 512;
const MAX_PAGE_SIZE: u32 = 100;
const MAX_OFFSET: u32 = 1_000_000;

fn validate_date(value: Option<&str>, name: &str) -> Result<(), String> {
    if let Some(value) = value {
        let bytes = value.as_bytes();
        if bytes.len() != 10
            || bytes[4] != b'-'
            || bytes[7] != b'-'
            || bytes
                .iter()
                .enumerate()
                .any(|(index, byte)| index != 4 && index != 7 && !byte.is_ascii_digit())
        {
            return Err(format!("O filtro {name} deve usar o formato AAAA-MM-DD."));
        }
    }
    Ok(())
}

pub fn search(db: &AppDatabase, request: SearchRequest) -> Result<SearchPage, String> {
    if request.query.len() > MAX_QUERY_LENGTH {
        return Err("A consulta de busca excede o limite de 512 caracteres.".to_string());
    }
    validate_date(request.updated_after.as_deref(), "updatedAfter")?;
    validate_date(request.updated_before.as_deref(), "updatedBefore")?;
    validate_date(request.due_after.as_deref(), "dueAfter")?;
    validate_date(request.due_before.as_deref(), "dueBefore")?;

    if request
        .project_status
        .as_deref()
        .is_some_and(|status| !["active", "paused", "completed", "archived"].contains(&status))
    {
        return Err("Status de projeto inválido.".to_string());
    }
    if request
        .task_status
        .as_deref()
        .is_some_and(|status| !["todo", "in_progress", "done"].contains(&status))
    {
        return Err("Status de tarefa inválido.".to_string());
    }
    if request
        .task_priority
        .as_deref()
        .is_some_and(|priority| !["low", "medium", "high"].contains(&priority))
    {
        return Err("Prioridade de tarefa inválida.".to_string());
    }

    let limit = request.limit.unwrap_or(30).clamp(1, MAX_PAGE_SIZE);
    let offset = request.offset.unwrap_or(0).min(MAX_OFFSET);
    let match_query = search_repository::normalize_query(&request.query);
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    let (items, total) =
        search_repository::search(&connection, &request, match_query.as_deref(), limit, offset)
            .map_err(|error| format!("Falha na busca: {error}"))?;
    Ok(SearchPage {
        items,
        total,
        limit,
        offset,
    })
}

pub fn rebuild(db: &AppDatabase) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    search_repository::rebuild(&connection)
        .map_err(|error| format!("Falha ao reconstruir índice de busca: {error}"))
}
