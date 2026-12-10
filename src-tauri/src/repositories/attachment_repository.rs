use rusqlite::{Connection, OptionalExtension, params};

use crate::models::attachment::Attachment;

fn map_attachment(row: &rusqlite::Row<'_>) -> rusqlite::Result<Attachment> {
    Ok(Attachment {
        id: row.get(0)?,
        note_id: row.get(1)?,
        filename: row.get(2)?,
        file_path: row.get(3)?,
        mime_type: row.get(4)?,
        size_bytes: row.get(5)?,
        created_at: row.get(6)?,
    })
}

pub fn list(connection: &Connection, note_id: &str) -> rusqlite::Result<Vec<Attachment>> {
    let mut statement = connection.prepare(
        "SELECT id, note_id, filename, file_path, mime_type, size_bytes, created_at
         FROM attachments WHERE note_id = ?1 ORDER BY created_at",
    )?;
    statement.query_map([note_id], map_attachment)?.collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Attachment>> {
    connection
        .query_row(
            "SELECT id, note_id, filename, file_path, mime_type, size_bytes, created_at
             FROM attachments WHERE id = ?1",
            [id],
            map_attachment,
        )
        .optional()
}

pub fn create(connection: &Connection, attachment: &Attachment) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO attachments
         (id, note_id, filename, file_path, mime_type, size_bytes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            attachment.id,
            attachment.note_id,
            attachment.filename,
            attachment.file_path,
            attachment.mime_type,
            attachment.size_bytes
        ],
    )?;
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM attachments WHERE id = ?1", [id])? > 0)
}
