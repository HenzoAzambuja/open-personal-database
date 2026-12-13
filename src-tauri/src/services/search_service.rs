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

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::Mutex};

    use rusqlite::Connection;

    use super::search;
    use crate::{database::AppDatabase, models::search::SearchRequest};

    fn database() -> AppDatabase {
        let mut connection = Connection::open_in_memory().expect("open database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        connection
            .execute(
                "INSERT INTO notes(id, title, updated_at) VALUES
                 ('first', 'Primeira', '2025-01-10 10:00:00'),
                 ('second', 'Segunda', '2025-01-10 18:30:00'),
                 ('third', 'Terceira', '2025-01-11 00:00:00')",
                [],
            )
            .expect("insert notes");
        AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: PathBuf::new(),
        }
    }

    fn request() -> SearchRequest {
        SearchRequest {
            query: String::new(),
            folder_id: None,
            favorite_only: None,
            tag_id: None,
            updated_after: None,
            updated_before: None,
            project_status: None,
            project_id: None,
            task_status: None,
            task_priority: None,
            due_before: None,
            due_after: None,
            overdue_only: None,
            limit: None,
            offset: None,
        }
    }

    #[test]
    fn validates_date_filters_and_clamps_pagination() {
        let db = database();
        let mut invalid = request();
        invalid.updated_before = Some("2025-1-10".to_string());
        assert!(search(&db, invalid).is_err());

        let mut paged = request();
        paged.limit = Some(500);
        paged.offset = Some(2_000_000);
        let page = search(&db, paged).expect("search with bounded pagination");
        assert_eq!(page.limit, 100);
        assert_eq!(page.offset, 1_000_000);
        assert!(page.items.is_empty());
    }

    #[test]
    fn date_filter_returns_rows_on_both_calendar_date_bounds() {
        let db = database();
        let mut request = request();
        request.updated_after = Some("2025-01-10".to_string());
        request.updated_before = Some("2025-01-10".to_string());
        let page = search(&db, request).expect("search one inclusive calendar day");
        let mut ids = page
            .items
            .into_iter()
            .map(|item| item.entity_id)
            .collect::<Vec<_>>();
        ids.sort();
        assert_eq!(page.total, 2);
        assert_eq!(ids, vec!["first", "second"]);
    }

    #[test]
    fn applies_query_filter_and_page_offset() {
        let db = database();
        let mut first_page = request();
        first_page.query = "Primeira".to_string();
        first_page.limit = Some(1);
        let page = search(&db, first_page).expect("search query");
        assert_eq!(page.total, 1);
        assert_eq!(page.items[0].entity_id, "first");

        let mut offset_page = request();
        offset_page.offset = Some(1);
        let page = search(&db, offset_page).expect("search with offset");
        assert_eq!(page.total, 3);
        assert_eq!(page.offset, 1);
        assert_eq!(page.items.len(), 2);
    }
}
