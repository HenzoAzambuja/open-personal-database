use rusqlite::{Connection, OptionalExtension, params};

use crate::models::note_template::NoteTemplate;

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<NoteTemplate>> {
    let mut statement = connection.prepare(
        "SELECT id, name, description, category, icon, content, is_builtin, created_at, updated_at
         FROM note_templates ORDER BY is_builtin DESC, name COLLATE NOCASE",
    )?;
    statement.query_map([], map_template)?.collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<NoteTemplate>> {
    connection.query_row(
        "SELECT id, name, description, category, icon, content, is_builtin, created_at, updated_at
         FROM note_templates WHERE id = ?1",
        [id],
        map_template,
    ).optional()
}

pub fn create(
    connection: &Connection,
    id: &str,
    name: &str,
    description: &str,
    category: &str,
    icon: &str,
    content: &str,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO note_templates (id, name, description, category, icon, content, is_builtin)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)",
        params![id, name, description, category, icon, content],
    )?;
    Ok(())
}

pub fn update(
    connection: &Connection,
    id: &str,
    name: &str,
    description: &str,
    category: &str,
    icon: &str,
    content: &str,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE note_templates SET name = ?2, description = ?3, category = ?4, icon = ?5,
         content = ?6, updated_at = CURRENT_TIMESTAMP WHERE id = ?1 AND is_builtin = 0",
        params![id, name, description, category, icon, content],
    )? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "DELETE FROM note_templates WHERE id = ?1 AND is_builtin = 0",
        [id],
    )? > 0)
}

fn map_template(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteTemplate> {
    Ok(NoteTemplate {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        category: row.get(3)?,
        icon: row.get(4)?,
        content: row.get(5)?,
        is_builtin: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}
