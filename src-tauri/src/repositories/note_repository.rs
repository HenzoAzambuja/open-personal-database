use rusqlite::{Connection, OptionalExtension, params};

use crate::models::note::Note;

fn map_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
    Ok(Note {
        id: row.get(0)?,
        folder_id: row.get(1)?,
        title: row.get(2)?,
        content: row.get(3)?,
        is_favorite: row.get::<_, i64>(4)? != 0,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes ORDER BY updated_at DESC, title COLLATE NOCASE",
    )?;
    statement.query_map([], map_note)?.collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Note>> {
    connection
        .query_row(
            "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
             FROM notes WHERE id = ?1",
            [id],
            map_note,
        )
        .optional()
}

pub fn backlinks(
    connection: &Connection,
    target_id: &str,
    target_title: &str,
) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes
         WHERE id != ?1
           AND instr(content, '[[') > 0
         ORDER BY title COLLATE NOCASE, id",
    )?;
    let mut candidates: Vec<Note> = statement
        .query_map([target_id], map_note)?
        .collect::<rusqlite::Result<_>>()?;
    let stable_target = format!("note:{target_id}");
    let normalized_title = target_title.to_lowercase();
    candidates.retain(|note| {
        let mut content = note.content.as_str();
        while let Some(open) = content.find("[[") {
            let target = &content[open + 2..];
            let Some(close) = target.find("]]") else {
                break;
            };
            let destination = target[..close].trim();
            if destination.eq_ignore_ascii_case(&stable_target)
                || destination.to_lowercase() == normalized_title
            {
                return true;
            }
            content = &target[close + 2..];
        }
        false
    });
    Ok(candidates)
}

pub fn recent(connection: &Connection) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.folder_id, n.title, n.content, n.is_favorite, n.created_at, n.updated_at
         FROM recent_notes r
         INNER JOIN notes n ON n.id = r.note_id
         ORDER BY r.opened_order DESC
         LIMIT 20",
    )?;
    statement.query_map([], map_note)?.collect()
}

pub fn record_opened(connection: &Connection, note_id: &str) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO recent_notes (note_id, opened_at, opened_order)
         VALUES (?1, strftime('%Y-%m-%d %H:%M:%f', 'now'),
                 COALESCE((SELECT MAX(opened_order) + 1 FROM recent_notes), 1))
         ON CONFLICT(note_id) DO UPDATE SET
             opened_at = excluded.opened_at,
             opened_order = excluded.opened_order",
        [note_id],
    )?;
    connection.execute(
        "DELETE FROM recent_notes
         WHERE note_id IN (
             SELECT note_id FROM recent_notes
             ORDER BY opened_order DESC
             LIMIT -1 OFFSET 20
         )",
        [],
    )?;
    Ok(())
}

pub fn search(connection: &Connection, query: &str) -> rusqlite::Result<Vec<Note>> {
    let pattern = format!("%{query}%");
    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes WHERE title LIKE ?1 OR content LIKE ?1
         ORDER BY updated_at DESC, title COLLATE NOCASE",
    )?;
    statement.query_map([pattern], map_note)?.collect()
}

pub fn favorites(connection: &Connection) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes WHERE is_favorite = 1 ORDER BY updated_at DESC",
    )?;
    statement.query_map([], map_note)?.collect()
}

pub fn in_project(connection: &Connection, project_id: &str) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.folder_id, n.title, n.content, n.is_favorite, n.created_at, n.updated_at
         FROM notes n INNER JOIN project_notes pn ON pn.note_id = n.id
         WHERE pn.project_id = ?1 ORDER BY n.updated_at DESC",
    )?;
    statement.query_map([project_id], map_note)?.collect()
}

pub fn with_tag(connection: &Connection, tag_id: &str) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.folder_id, n.title, n.content, n.is_favorite, n.created_at, n.updated_at
         FROM notes n INNER JOIN note_tags nt ON nt.note_id = n.id
         WHERE nt.tag_id = ?1 ORDER BY n.updated_at DESC",
    )?;
    statement.query_map([tag_id], map_note)?.collect()
}

pub fn project_ids(connection: &Connection, note_id: &str) -> rusqlite::Result<Vec<String>> {
    let mut statement =
        connection.prepare("SELECT project_id FROM project_notes WHERE note_id = ?1")?;
    statement.query_map([note_id], |row| row.get(0))?.collect()
}

pub fn tag_ids(connection: &Connection, note_id: &str) -> rusqlite::Result<Vec<String>> {
    let mut statement = connection.prepare("SELECT tag_id FROM note_tags WHERE note_id = ?1")?;
    statement.query_map([note_id], |row| row.get(0))?.collect()
}

pub fn create(
    connection: &Connection,
    id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &str,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO notes (id, folder_id, title, content) VALUES (?1, ?2, ?3, ?4)",
        params![id, folder_id, title, content],
    )?;
    Ok(())
}

pub fn update(
    connection: &Connection,
    id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &str,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE notes SET folder_id = ?2, title = ?3, content = ?4,
         updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
        params![id, folder_id, title, content],
    )? > 0)
}

pub fn set_favorite(connection: &Connection, id: &str, favorite: bool) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE notes SET is_favorite = ?2, updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
        params![id, i64::from(favorite)],
    )? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM notes WHERE id = ?1", [id])? > 0)
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::{backlinks, create, delete, recent, record_opened, update};
    use crate::models::attachment::Attachment;
    use crate::repositories::{attachment_repository, project_repository, tag_repository};

    fn install_test_schema(connection: &Connection) {
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("apply initial schema");
        connection
            .execute_batch(include_str!("../../migrations/002_query_indexes.sql"))
            .expect("apply index schema");
        connection
            .execute_batch(include_str!("../../migrations/003_recent_notes.sql"))
            .expect("apply recent notes schema");
    }

    fn test_connection() -> Connection {
        let connection = Connection::open_in_memory().expect("in-memory database");
        install_test_schema(&connection);
        connection
    }

    #[test]
    fn deleting_note_cascades_project_tag_and_attachment_records() {
        let connection = test_connection();
        create(&connection, "note-id", None, "Note", "").expect("create note");
        project_repository::create(&connection, "project-id", "Project", None, "active")
            .expect("create project");
        tag_repository::create(&connection, "tag-id", "Tag", None).expect("create tag");
        project_repository::associate(&connection, "project-id", "note-id")
            .expect("associate project");
        tag_repository::associate(&connection, "note-id", "tag-id").expect("associate tag");
        attachment_repository::create(
            &connection,
            &Attachment {
                id: "attachment-id".to_string(),
                note_id: "note-id".to_string(),
                filename: "file.pdf".to_string(),
                file_path: "attachments/file".to_string(),
                mime_type: Some("application/pdf".to_string()),
                size_bytes: Some(12),
                created_at: String::new(),
            },
        )
        .expect("create attachment");

        assert!(delete(&connection, "note-id").expect("delete note"));
        let remaining: i64 = connection
            .query_row(
                "SELECT (SELECT count(*) FROM project_notes)
                      + (SELECT count(*) FROM note_tags)
                      + (SELECT count(*) FROM attachments)",
                [],
                |row| row.get(0),
            )
            .expect("count cascaded records");
        assert_eq!(remaining, 0);
    }

    #[test]
    fn backlinks_find_stable_and_legacy_links_once_and_exclude_self() {
        let connection = test_connection();
        create(&connection, "target", None, "Java", "").expect("create target");
        create(
            &connection,
            "stable-source",
            None,
            "Spring Boot",
            "[[note:target]] [[note:target]]",
        )
        .expect("create stable source");
        create(
            &connection,
            "legacy-source",
            None,
            "POO",
            "Referência: [[jAvA]]",
        )
        .expect("create legacy source");
        create(
            &connection,
            "self-source",
            None,
            "Self",
            "[[note:self-source]]",
        )
        .expect("create self source");

        let linked = backlinks(&connection, "target", "Java").expect("load backlinks");
        assert_eq!(
            linked
                .iter()
                .map(|note| note.id.as_str())
                .collect::<Vec<_>>(),
            vec!["legacy-source", "stable-source"]
        );

        update(&connection, "target", None, "Renamed Java", "").expect("rename target");
        assert_eq!(
            backlinks(&connection, "target", "Renamed Java")
                .expect("load backlinks after rename")
                .iter()
                .map(|note| note.id.as_str())
                .collect::<Vec<_>>(),
            vec!["stable-source"]
        );
    }

    #[test]
    fn backlinks_match_legacy_titles_with_unicode_case_folding() {
        let connection = test_connection();
        create(&connection, "target", None, "Coração", "").expect("create target");
        create(
            &connection,
            "source",
            None,
            "Source",
            "Referência: [[CORAÇÃO]]",
        )
        .expect("create source");

        assert_eq!(
            backlinks(&connection, "target", "Coração").expect("load unicode title backlink")[0].id,
            "source"
        );
    }

    #[test]
    fn backlinks_follow_content_edits_and_disappear_when_source_is_deleted() {
        let connection = test_connection();
        create(&connection, "target-a", None, "A", "").expect("create A");
        create(&connection, "target-b", None, "B", "").expect("create B");
        create(&connection, "source", None, "Source", "[[note:target-a]]").expect("create source");

        assert_eq!(
            backlinks(&connection, "target-a", "A")
                .expect("load initial backlink")
                .len(),
            1
        );
        update(&connection, "source", None, "Source", "[[note:target-b]]")
            .expect("change source content");
        assert!(
            backlinks(&connection, "target-a", "A")
                .expect("load removed backlink")
                .is_empty()
        );
        assert_eq!(
            backlinks(&connection, "target-b", "B").expect("load added backlink")[0].id,
            "source"
        );
        delete(&connection, "source").expect("delete source");
        assert!(
            backlinks(&connection, "target-b", "B")
                .expect("load backlinks after source deletion")
                .is_empty()
        );
    }

    #[test]
    fn recent_notes_move_to_front_are_limited_and_cascade_on_delete() {
        let connection = test_connection();
        for index in 0..21 {
            let id = format!("note-{index}");
            create(&connection, &id, None, &id, "").expect("create recent note");
            record_opened(&connection, &id).expect("record note open");
        }
        record_opened(&connection, "note-0").expect("reopen oldest note");

        let items = recent(&connection).expect("load recent notes");
        assert_eq!(items.len(), 20);
        assert_eq!(items[0].id, "note-0");
        assert!(!items.iter().any(|note| note.id == "note-1"));

        delete(&connection, "note-0").expect("delete recent note");
        assert!(
            recent(&connection)
                .expect("load recents after delete")
                .iter()
                .all(|note| note.id != "note-0")
        );
    }

    #[test]
    fn recent_notes_persist_after_reopening_the_database() {
        let path =
            std::env::temp_dir().join(format!("opd-recents-test-{}.sqlite3", uuid::Uuid::new_v4()));
        {
            let connection = Connection::open(&path).expect("open persistent test database");
            install_test_schema(&connection);
            create(&connection, "persistent-note", None, "Persistent", "")
                .expect("create persistent note");
            record_opened(&connection, "persistent-note").expect("record note open");
        }
        {
            let connection = Connection::open(&path).expect("reopen persistent test database");
            let items = recent(&connection).expect("load recent notes after reopening");
            assert_eq!(items.len(), 1);
            assert_eq!(items[0].id, "persistent-note");
        }
        std::fs::remove_file(path).expect("remove persistent test database");
    }
}
