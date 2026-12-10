use rusqlite::{Connection, OptionalExtension, params};

use crate::models::project::{Project, ProjectSummary};

fn map_project(row: &rusqlite::Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        status: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn map_project_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProjectSummary> {
    Ok(ProjectSummary {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        status: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
        total_tasks: row.get(6)?,
        completed_tasks: row.get(7)?,
        overdue_tasks: row.get(8)?,
        progress_percent: 0.0,
    })
}

const SUMMARY_SELECT: &str = "
    SELECT
        p.id,
        p.name,
        p.description,
        p.status,
        p.created_at,
        p.updated_at,
        COUNT(t.id) AS total_tasks,
        COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0) AS completed_tasks,
        COALESCE(SUM(CASE
            WHEN t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < date('now', 'localtime')
            THEN 1 ELSE 0
        END), 0) AS overdue_tasks
    FROM projects p
    LEFT JOIN tasks t ON t.project_id = p.id
";

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<Project>> {
    let mut statement = connection.prepare(
        "SELECT id, name, description, status, created_at, updated_at
         FROM projects ORDER BY updated_at DESC, name COLLATE NOCASE",
    )?;
    statement.query_map([], map_project)?.collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Project>> {
    connection
        .query_row(
            "SELECT id, name, description, status, created_at, updated_at
             FROM projects WHERE id = ?1",
            [id],
            map_project,
        )
        .optional()
}

pub fn list_summaries(connection: &Connection) -> rusqlite::Result<Vec<ProjectSummary>> {
    let sql =
        format!("{SUMMARY_SELECT} GROUP BY p.id ORDER BY p.updated_at DESC, p.name COLLATE NOCASE");
    let mut statement = connection.prepare(&sql)?;
    statement.query_map([], map_project_summary)?.collect()
}

pub fn get_summary(connection: &Connection, id: &str) -> rusqlite::Result<Option<ProjectSummary>> {
    let sql = format!("{SUMMARY_SELECT} WHERE p.id = ?1 GROUP BY p.id");
    connection
        .query_row(&sql, [id], map_project_summary)
        .optional()
}

pub fn exists(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
        [id],
        |row| row.get(0),
    )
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
