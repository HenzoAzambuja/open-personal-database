use rusqlite::{Connection, OptionalExtension, params};

use crate::models::tag::Tag;

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<Tag>> {
    let mut statement =
        connection.prepare("SELECT id, name, color FROM tags ORDER BY name COLLATE NOCASE")?;
    statement
        .query_map([], |row| {
            Ok(Tag {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
            })
        })?
        .collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Tag>> {
    connection
        .query_row(
            "SELECT id, name, color FROM tags WHERE id = ?1",
            [id],
            |row| {
                Ok(Tag {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                })
            },
        )
        .optional()
}

pub fn create(
    connection: &Connection,
    id: &str,
    name: &str,
    color: Option<&str>,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO tags (id, name, color) VALUES (?1, ?2, ?3)",
        params![id, name, color],
    )?;
    Ok(())
}

pub fn rename(connection: &Connection, id: &str, name: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("UPDATE tags SET name = ?2 WHERE id = ?1", params![id, name])? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM tags WHERE id = ?1", [id])? > 0)
}

pub fn associate(connection: &Connection, note_id: &str, tag_id: &str) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?1, ?2)",
        params![note_id, tag_id],
    )?;
    Ok(())
}

pub fn disassociate(
    connection: &Connection,
    note_id: &str,
    tag_id: &str,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "DELETE FROM note_tags WHERE note_id = ?1 AND tag_id = ?2",
        params![note_id, tag_id],
    )? > 0)
}
