use rusqlite::{Connection, OptionalExtension, params};

use crate::models::task::{DashboardStats, RecentActivity, Task};

const TASK_SELECT: &str = "
    SELECT
        t.id,
        t.project_id,
        p.name,
        t.title,
        t.description,
        t.status,
        t.priority,
        t.due_date,
        CASE
            WHEN t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < date('now', 'localtime')
            THEN 1 ELSE 0
        END AS is_overdue,
        t.created_at,
        t.updated_at,
        t.completed_at
    FROM tasks t
    INNER JOIN projects p ON p.id = t.project_id
";

const TASK_ORDER: &str = "
    ORDER BY
        CASE t.status
            WHEN 'in_progress' THEN 0
            WHEN 'todo' THEN 1
            ELSE 2
        END,
        CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END,
        t.due_date ASC,
        CASE t.priority
            WHEN 'high' THEN 0
            WHEN 'medium' THEN 1
            ELSE 2
        END,
        t.updated_at DESC
";

fn map_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        project_id: row.get(1)?,
        project_name: row.get(2)?,
        title: row.get(3)?,
        description: row.get(4)?,
        status: row.get(5)?,
        priority: row.get(6)?,
        due_date: row.get(7)?,
        is_overdue: row.get::<_, i64>(8)? != 0,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
        completed_at: row.get(11)?,
    })
}

pub fn create(
    connection: &Connection,
    id: &str,
    project_id: &str,
    title: &str,
    description: Option<&str>,
    status: &str,
    priority: &str,
    due_date: Option<&str>,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO tasks (id, project_id, title, description, status, priority, due_date, completed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, CASE WHEN ?5 = 'done' THEN CURRENT_TIMESTAMP ELSE NULL END)",
        params![id, project_id, title, description, status, priority, due_date],
    )?;
    Ok(())
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Task>> {
    let sql = format!("{TASK_SELECT} WHERE t.id = ?1");
    connection.query_row(&sql, [id], map_task).optional()
}

pub fn list_all(connection: &Connection) -> rusqlite::Result<Vec<Task>> {
    let sql = format!("{TASK_SELECT} {TASK_ORDER}");
    let mut statement = connection.prepare(&sql)?;
    statement.query_map([], map_task)?.collect()
}

pub fn list_by_project(connection: &Connection, project_id: &str) -> rusqlite::Result<Vec<Task>> {
    let sql = format!("{TASK_SELECT} WHERE t.project_id = ?1 {TASK_ORDER}");
    let mut statement = connection.prepare(&sql)?;
    statement.query_map([project_id], map_task)?.collect()
}

pub fn list_overdue(connection: &Connection) -> rusqlite::Result<Vec<Task>> {
    let sql = format!(
        "{TASK_SELECT}
         WHERE t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < date('now', 'localtime')
         ORDER BY t.due_date ASC, CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, t.updated_at DESC"
    );
    let mut statement = connection.prepare(&sql)?;
    statement.query_map([], map_task)?.collect()
}

pub fn list_by_status(
    connection: &Connection,
    status: &str,
    limit: Option<i64>,
) -> rusqlite::Result<Vec<Task>> {
    let order = if status == "done" {
        "ORDER BY t.completed_at DESC, t.updated_at DESC"
    } else {
        "ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC, CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, t.updated_at DESC"
    };
    let limit_clause = limit
        .map(|value| format!("LIMIT {value}"))
        .unwrap_or_default();
    let sql = format!("{TASK_SELECT} WHERE t.status = ?1 {order} {limit_clause}");
    let mut statement = connection.prepare(&sql)?;
    statement.query_map([status], map_task)?.collect()
}

pub fn update(
    connection: &Connection,
    id: &str,
    title: &str,
    description: Option<&str>,
    status: &str,
    priority: &str,
    due_date: Option<&str>,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE tasks
         SET title = ?2,
             description = ?3,
             status = ?4,
             priority = ?5,
             due_date = ?6,
             completed_at = CASE
                 WHEN ?4 = 'done' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                 ELSE NULL
             END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?1",
        params![id, title, description, status, priority, due_date],
    )? > 0)
}

pub fn update_status(connection: &Connection, id: &str, status: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE tasks
         SET status = ?2,
             completed_at = CASE
                 WHEN ?2 = 'done' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                 ELSE NULL
             END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?1",
        params![id, status],
    )? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM tasks WHERE id = ?1", [id])? > 0)
}

pub fn dashboard_stats(connection: &Connection) -> rusqlite::Result<DashboardStats> {
    connection.query_row(
        "SELECT
            (SELECT COUNT(*) FROM projects) AS total_projects,
            (SELECT COUNT(*) FROM projects WHERE status = 'active') AS active_projects,
            (SELECT COUNT(*) FROM projects WHERE status = 'completed') AS completed_projects,
            (SELECT COUNT(*) FROM tasks WHERE status = 'todo') AS todo_tasks,
            (SELECT COUNT(*) FROM tasks WHERE status = 'in_progress') AS in_progress_tasks,
            (SELECT COUNT(*) FROM tasks WHERE status = 'done') AS done_tasks,
            (SELECT COUNT(*) FROM tasks WHERE status != 'done' AND due_date IS NOT NULL AND due_date < date('now', 'localtime')) AS overdue_tasks",
        [],
        |row| {
            Ok(DashboardStats {
                total_projects: row.get(0)?,
                active_projects: row.get(1)?,
                completed_projects: row.get(2)?,
                todo_tasks: row.get(3)?,
                in_progress_tasks: row.get(4)?,
                done_tasks: row.get(5)?,
                overdue_tasks: row.get(6)?,
            })
        },
    )
}

pub fn recent_activities(
    connection: &Connection,
    limit: i64,
) -> rusqlite::Result<Vec<RecentActivity>> {
    let mut statement = connection.prepare(
        "SELECT kind, entity_id, title, project_id, project_name, timestamp
         FROM (
             SELECT
                 'project_updated' AS kind,
                 p.id AS entity_id,
                 p.name AS title,
                 p.id AS project_id,
                 p.name AS project_name,
                 p.updated_at AS timestamp
             FROM projects p
             UNION ALL
             SELECT
                 'task_created' AS kind,
                 t.id AS entity_id,
                 t.title AS title,
                 t.project_id AS project_id,
                 p.name AS project_name,
                 t.created_at AS timestamp
             FROM tasks t
             INNER JOIN projects p ON p.id = t.project_id
             UNION ALL
             SELECT
                 'task_completed' AS kind,
                 t.id AS entity_id,
                 t.title AS title,
                 t.project_id AS project_id,
                 p.name AS project_name,
                 t.completed_at AS timestamp
             FROM tasks t
             INNER JOIN projects p ON p.id = t.project_id
             WHERE t.status = 'done' AND t.completed_at IS NOT NULL
         )
         ORDER BY timestamp DESC, entity_id DESC
         LIMIT ?1",
    )?;
    statement
        .query_map([limit], |row| {
            Ok(RecentActivity {
                kind: row.get(0)?,
                entity_id: row.get(1)?,
                title: row.get(2)?,
                project_id: row.get(3)?,
                project_name: row.get(4)?,
                timestamp: row.get(5)?,
            })
        })?
        .collect()
}
