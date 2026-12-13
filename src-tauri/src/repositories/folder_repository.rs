use rusqlite::{Connection, OptionalExtension, params};

use crate::models::folder::Folder;

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<Folder>> {
    let mut statement = connection.prepare(
        "SELECT id, name, parent_id, created_at FROM folders ORDER BY name COLLATE NOCASE",
    )?;
    statement
        .query_map([], |row| {
            Ok(Folder {
                id: row.get(0)?,
                name: row.get(1)?,
                parent_id: row.get(2)?,
                created_at: row.get(3)?,
            })
        })?
        .collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Folder>> {
    connection
        .query_row(
            "SELECT id, name, parent_id, created_at FROM folders WHERE id = ?1",
            [id],
            |row| {
                Ok(Folder {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    parent_id: row.get(2)?,
                    created_at: row.get(3)?,
                })
            },
        )
        .optional()
}

pub fn exists(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM folders WHERE id = ?1)",
        [id],
        |row| row.get(0),
    )
}

pub fn create(
    connection: &Connection,
    id: &str,
    name: &str,
    parent_id: Option<&str>,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO folders (id, name, parent_id) VALUES (?1, ?2, ?3)",
        params![id, name, parent_id],
    )?;
    Ok(())
}

pub fn rename(connection: &Connection, id: &str, name: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE folders SET name = ?2 WHERE id = ?1",
        params![id, name],
    )? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM folders WHERE id = ?1", [id])? > 0)
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::{create, delete};
    use crate::repositories::note_repository;

    #[test]
    fn deleting_folder_preserves_notes_without_a_folder() {
        let connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("apply initial schema");
        create(&connection, "folder-id", "Folder", None).expect("create folder");
        note_repository::create(&connection, "note-id", Some("folder-id"), "Note", "")
            .expect("create note");

        assert!(delete(&connection, "folder-id").expect("delete folder"));
        let note = note_repository::get(&connection, "note-id")
            .expect("query note")
            .expect("note remains");
        assert_eq!(note.folder_id, None);
    }
}
