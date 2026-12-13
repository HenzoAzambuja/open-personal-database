use rusqlite::{Connection, params};

use crate::models::search::{SearchRequest, SearchResult};

fn map_result(row: &rusqlite::Row<'_>) -> rusqlite::Result<SearchResult> {
    Ok(SearchResult {
        entity_type: row.get(0)?,
        entity_id: row.get(1)?,
        title: row.get(2)?,
        snippet: row.get(3)?,
        folder_id: row.get(4)?,
        folder_name: row.get(5)?,
        updated_at: row.get(6)?,
        is_favorite: row.get::<_, Option<i64>>(7)?.map(|value| value != 0),
        description: row.get(8)?,
        status: row.get(9)?,
        project_id: row.get(10)?,
        project_name: row.get(11)?,
        priority: row.get(12)?,
        due_date: row.get(13)?,
        is_overdue: row.get::<_, Option<i64>>(14)?.map(|value| value != 0),
        color: row.get(15)?,
        rank: row.get(16)?,
    })
}

pub fn search(
    connection: &Connection,
    request: &SearchRequest,
    match_query: Option<&str>,
    limit: u32,
    offset: u32,
) -> rusqlite::Result<(Vec<SearchResult>, i64)> {
    let matches_cte = if match_query.is_some() {
        "SELECT rowid, entity_type, entity_id,
                    highlight(search_index, 2, '<mark>', '</mark>') AS title,
                    snippet(search_index, 3, '<mark>', '</mark>', ' … ', 18) AS snippet,
                    bm25(search_index, 0.0, 0.0, 8.0, 1.0, 0.5) AS rank
             FROM search_index WHERE search_index MATCH :match_query"
    } else {
        "SELECT rowid, entity_type, entity_id, title,
                    substr(body, 1, 200) AS snippet, 0.0 AS rank
             FROM search_index WHERE :match_query IS NULL"
    };
    let sql = format!(
        "WITH matches AS ({matches_cte})
         SELECT
            s.entity_type, s.entity_id, s.title, s.snippet,
            n.folder_id, f.name, n.updated_at, n.is_favorite,
            CASE WHEN s.entity_type = 'project' THEN p.description
                 WHEN s.entity_type = 'task' THEN t.description ELSE NULL END AS description,
            CASE WHEN s.entity_type = 'project' THEN p.status
                 WHEN s.entity_type = 'task' THEN t.status ELSE NULL END AS status,
            t.project_id, pr.name, t.priority, t.due_date,
            CASE WHEN t.id IS NOT NULL AND t.status != 'done'
                      AND t.due_date IS NOT NULL AND t.due_date < date('now', 'localtime')
                 THEN 1 WHEN t.id IS NOT NULL THEN 0 ELSE NULL END AS is_overdue,
            g.color,
            s.rank AS rank,
            COUNT(*) OVER() AS total
         FROM matches s
         LEFT JOIN notes n ON s.entity_type = 'note' AND n.id = s.entity_id
         LEFT JOIN folders f ON f.id = n.folder_id
         LEFT JOIN projects p ON s.entity_type = 'project' AND p.id = s.entity_id
         LEFT JOIN tasks t ON s.entity_type = 'task' AND t.id = s.entity_id
         LEFT JOIN projects pr ON pr.id = t.project_id
         LEFT JOIN tags g ON s.entity_type = 'tag' AND g.id = s.entity_id
         WHERE (:folder_id IS NULL OR (s.entity_type = 'note' AND n.folder_id = :folder_id))
           AND (:favorite_only != 1 OR (s.entity_type = 'note' AND n.is_favorite = 1))
           AND (:tag_id IS NULL OR (s.entity_type = 'note' AND EXISTS (
                SELECT 1 FROM note_tags nt WHERE nt.note_id = n.id AND nt.tag_id = :tag_id)))
           -- The UI accepts calendar dates; both bounds include the entire selected day.
           AND (:updated_after IS NULL OR (s.entity_type = 'note' AND n.updated_at >= :updated_after))
           AND (:updated_before IS NULL OR (s.entity_type = 'note' AND n.updated_at < date(:updated_before, '+1 day')))
           AND (:project_status IS NULL OR (s.entity_type = 'project' AND p.status = :project_status))
           AND (:project_id IS NULL OR (s.entity_type = 'task' AND t.project_id = :project_id))
           AND (:task_status IS NULL OR (s.entity_type = 'task' AND t.status = :task_status))
           AND (:task_priority IS NULL OR (s.entity_type = 'task' AND t.priority = :task_priority))
           AND (:due_after IS NULL OR (s.entity_type = 'task' AND t.due_date >= :due_after))
           AND (:due_before IS NULL OR (s.entity_type = 'task' AND t.due_date <= :due_before))
           AND (:overdue_only != 1 OR (s.entity_type = 'task' AND t.status != 'done'
                AND t.due_date IS NOT NULL AND t.due_date < date('now', 'localtime')))
         ORDER BY s.rank ASC, s.entity_type, s.title COLLATE NOCASE
         LIMIT :limit OFFSET :offset"
    );
    let mut statement = connection.prepare(&sql)?;
    let mut rows = statement.query(params![
        match_query,
        request.folder_id,
        request.favorite_only.unwrap_or(false) as i32,
        request.tag_id,
        request.updated_after,
        request.updated_before,
        request.project_status,
        request.project_id,
        request.task_status,
        request.task_priority,
        request.due_after,
        request.due_before,
        request.overdue_only.unwrap_or(false) as i32,
        limit,
        offset,
    ])?;
    let mut items = Vec::new();
    let mut total = 0;
    while let Some(row) = rows.next()? {
        total = row.get::<_, i64>(17)?;
        items.push(map_result(row)?);
    }
    Ok((items, total))
}

pub fn rebuild(connection: &Connection) -> rusqlite::Result<()> {
    let transaction = connection.unchecked_transaction()?;
    transaction.execute("DELETE FROM search_index", [])?;
    transaction.execute("DELETE FROM search_entity_rows", [])?;
    transaction.execute_batch(
        "INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
         SELECT 'note', id, title, content, '' FROM notes
         UNION ALL SELECT 'folder', id, name, '', '' FROM folders
         UNION ALL SELECT 'project', id, name, COALESCE(description, ''), status FROM projects
         UNION ALL SELECT 'task', id, title, COALESCE(description, ''), status || ' ' || priority FROM tasks
         UNION ALL SELECT 'tag', id, name, '', '' FROM tags;",
    )?;
    transaction.execute(
        "INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
         SELECT entity_type, entity_id, rowid FROM search_index",
        [],
    )?;
    transaction.commit()
}

pub fn normalize_query(query: &str) -> Option<String> {
    let terms = query
        .split(|character: char| !character.is_alphanumeric())
        .filter(|term| !term.is_empty())
        .take(20)
        .map(|term| format!("\"{term}\""))
        .collect::<Vec<_>>();
    (!terms.is_empty()).then(|| terms.join(" AND "))
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::{normalize_query, rebuild, search};
    use crate::{database::AppDatabase, models::search::SearchRequest};

    fn connection() -> Connection {
        let mut connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("apply all migrations");
        connection
    }

    fn request(query: &str) -> SearchRequest {
        SearchRequest {
            query: query.to_string(),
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

    fn find(connection: &Connection, query: &str) -> Vec<String> {
        let request = request(query);
        let match_query = normalize_query(query);
        search(connection, &request, match_query.as_deref(), 100, 0)
            .expect("execute search")
            .0
            .into_iter()
            .map(|item| item.entity_id)
            .collect()
    }

    #[test]
    fn indexes_all_entities_and_matches_accented_multi_term_queries() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO folders(id, name) VALUES ('folder', 'Pesquisa avançada')",
                [],
            )
            .expect("insert folder");
        connection
            .execute("INSERT INTO notes(id, folder_id, title, content) VALUES ('note', 'folder', 'Coração', 'conteúdo privado')", [])
            .expect("insert note");
        connection
            .execute(
                "INSERT INTO notes(id, title, content) VALUES ('standalone-note', 'Nota independente', 'conteudo sem pasta')",
                [],
            )
            .expect("insert note without folder");
        connection
            .execute("INSERT INTO projects(id, name, description) VALUES ('project', 'Projeto', 'pesquisa avançada')", [])
            .expect("insert project");
        connection
            .execute("INSERT INTO tasks(id, project_id, title, description) VALUES ('task', 'project', 'Revisão', 'pesquisa avançada')", [])
            .expect("insert task");
        connection
            .execute(
                "INSERT INTO tags(id, name) VALUES ('tag', 'pesquisa avançada')",
                [],
            )
            .expect("insert tag");

        assert_eq!(find(&connection, "CORACAO"), vec!["note"]);
        assert_eq!(find(&connection, "independente"), vec!["standalone-note"]);
        let mut multi = find(&connection, "pesquisa avançada");
        multi.sort();
        assert_eq!(multi, vec!["folder", "project", "tag", "task"]);
        assert_eq!(find(&connection, "\" ) OR *"), Vec::<String>::new());
    }

    #[test]
    fn triggers_keep_created_updated_and_deleted_records_synchronized() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO notes(id, title, content) VALUES ('note', 'primeiro', 'conteúdo')",
                [],
            )
            .expect("insert note");
        assert_eq!(connection.query_row(
            "SELECT COUNT(*) FROM search_entity_rows WHERE entity_type = 'note' AND entity_id = 'note'",
            [],
            |row| row.get::<_, i64>(0),
        ).expect("mapping created"), 1);
        assert_eq!(find(&connection, "primeiro"), vec!["note"]);
        connection
            .execute("UPDATE notes SET title = 'segundo' WHERE id = 'note'", [])
            .expect("update note");
        assert!(find(&connection, "primeiro").is_empty());
        assert_eq!(find(&connection, "segundo"), vec!["note"]);
        connection
            .execute("DELETE FROM notes WHERE id = 'note'", [])
            .expect("delete note");
        assert!(find(&connection, "segundo").is_empty());
        assert_eq!(connection.query_row(
            "SELECT COUNT(*) FROM search_entity_rows WHERE entity_type = 'note' AND entity_id = 'note'",
            [],
            |row| row.get::<_, i64>(0),
        ).expect("mapping removed"), 0);
    }

    #[test]
    fn rolled_back_entity_changes_do_not_leak_into_the_search_index() {
        let connection = connection();
        connection
            .execute_batch(
                "BEGIN;
                 INSERT INTO notes(id, title, content) VALUES ('rolled-back', 'Temporária', '');
                 ROLLBACK;",
            )
            .expect("rollback note insert");
        assert!(find(&connection, "temporaria").is_empty());
    }

    #[test]
    fn rebuild_restores_index_rows_and_empty_or_special_queries_are_safe() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO notes(id, title, content) VALUES ('note', 'Reconstrução', '')",
                [],
            )
            .expect("insert note");
        connection
            .execute("DELETE FROM search_index", [])
            .expect("simulate missing index rows");
        rebuild(&connection).expect("rebuild index");
        assert_eq!(find(&connection, "reconstrucao"), vec!["note"]);
        assert_eq!(
            normalize_query("   !!! \" OR *"),
            Some("\"OR\"".to_string())
        );
        assert_eq!(normalize_query(" -- ... "), None);
    }

    #[test]
    fn filters_and_pagination_are_applied_before_rows_are_returned() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO folders(id, name) VALUES ('folder', 'Pasta')",
                [],
            )
            .expect("insert folder");
        connection
            .execute(
                "INSERT INTO notes(id, folder_id, title, is_favorite) VALUES
                 ('fav', 'folder', 'Alfa', 1), ('plain', 'folder', 'Beta', 0),
                 ('fav-2', 'folder', 'Gamma', 1)",
                [],
            )
            .expect("insert notes");
        let mut request = request("");
        request.folder_id = Some("folder".to_string());
        request.favorite_only = Some(true);
        let (items, total) =
            search(&connection, &request, None, 1, 0).expect("first filtered page");
        assert_eq!(total, 2);
        assert_eq!(items[0].entity_id, "fav");
        let (next_page, next_total) =
            search(&connection, &request, None, 1, 1).expect("second filtered page");
        assert_eq!(next_total, 2);
        assert_eq!(next_page[0].entity_id, "fav-2");
    }

    #[test]
    fn overdue_filter_excludes_completed_tasks_and_keeps_project_context() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO projects(id, name) VALUES ('project', 'Projeto')",
                [],
            )
            .expect("insert project");
        connection
            .execute(
                "INSERT INTO tasks(id, project_id, title, due_date)
                 VALUES ('late', 'project', 'Atrasada', '2000-01-01')",
                [],
            )
            .expect("insert overdue task");
        connection
            .execute(
                "INSERT INTO tasks(id, project_id, title, status, due_date, completed_at)
                 VALUES ('done', 'project', 'Concluída', 'done', '2000-01-01', CURRENT_TIMESTAMP)",
                [],
            )
            .expect("insert completed task");
        let mut request = request("");
        request.overdue_only = Some(true);
        request.project_id = Some("project".to_string());
        let (items, total) =
            search(&connection, &request, None, 30, 0).expect("filter overdue tasks");
        assert_eq!(total, 1);
        assert_eq!(items[0].entity_id, "late");
        assert_eq!(items[0].project_name.as_deref(), Some("Projeto"));
        assert_eq!(items[0].is_overdue, Some(true));
    }

    #[test]
    fn updated_date_bounds_include_the_full_boundary_days() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO notes(id, title, updated_at) VALUES
                 ('before', 'Antes', '2025-01-09 23:59:59'),
                 ('start', 'Inicio do limite', '2025-01-10 00:00:00'),
                 ('end', 'Fim do limite', '2025-01-12 23:59:59'),
                 ('after', 'Depois', '2025-01-13 00:00:00')",
                [],
            )
            .expect("insert notes with timestamp boundaries");
        let mut request = request("");
        request.updated_after = Some("2025-01-10".to_string());
        request.updated_before = Some("2025-01-12".to_string());

        let (items, total) =
            search(&connection, &request, None, 30, 0).expect("search inclusive date bounds");
        let mut ids = items
            .into_iter()
            .map(|item| item.entity_id)
            .collect::<Vec<_>>();
        ids.sort();
        assert_eq!(total, 2);
        assert_eq!(ids, vec!["end", "start"]);
    }

    #[test]
    fn updated_date_filter_excludes_entities_without_note_timestamps() {
        let connection = connection();
        connection
            .execute(
                "INSERT INTO projects(id, name) VALUES ('project', 'Projeto')",
                [],
            )
            .expect("insert project");
        connection
            .execute(
                "INSERT INTO notes(id, title, updated_at) VALUES ('note', 'Nota', '2025-01-10 12:30:00')",
                [],
            )
            .expect("insert note");
        let mut request = request("");
        request.updated_before = Some("2025-01-10".to_string());

        let (items, total) =
            search(&connection, &request, None, 30, 0).expect("search with date filter");
        assert_eq!(total, 1);
        assert_eq!(items[0].entity_id, "note");
    }
}
