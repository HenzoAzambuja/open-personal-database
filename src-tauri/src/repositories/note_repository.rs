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

    use super::{create, delete};
    use crate::models::attachment::Attachment;
    use crate::repositories::{attachment_repository, project_repository, tag_repository};

    #[test]
    fn deleting_note_cascades_project_tag_and_attachment_records() {
        let connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("apply initial schema");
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
}
