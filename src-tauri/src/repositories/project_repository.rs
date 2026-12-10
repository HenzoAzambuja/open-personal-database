use rusqlite::{Connection, params};

use crate::models::project::Project;

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<Project>> {
    let mut statement = connection.prepare(
        "SELECT id, name, description, status, created_at, updated_at
         FROM projects ORDER BY updated_at DESC, name COLLATE NOCASE",
    )?;
    statement
        .query_map([], |row| {
            Ok(Project {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                status: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })?
        .collect()
}

pub fn create(
    connection: &Connection,
    id: &str,
    name: &str,
    description: Option<&str>,
    status: &str,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO projects (id, name, description, status) VALUES (?1, ?2, ?3, ?4)",
        params![id, name, description, status],
    )?;
    Ok(())
}

pub fn update(
    connection: &Connection,
    id: &str,
    name: &str,
    description: Option<&str>,
    status: &str,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE projects SET name = ?2, description = ?3, status = ?4,
         updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
        params![id, name, description, status],
    )? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM projects WHERE id = ?1", [id])? > 0)
}

pub fn associate(connection: &Connection, project_id: &str, note_id: &str) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT OR IGNORE INTO project_notes (project_id, note_id) VALUES (?1, ?2)",
        params![project_id, note_id],
    )?;
    Ok(())
}

pub fn disassociate(
    connection: &Connection,
    project_id: &str,
    note_id: &str,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "DELETE FROM project_notes WHERE project_id = ?1 AND note_id = ?2",
        params![project_id, note_id],
    )? > 0)
}
