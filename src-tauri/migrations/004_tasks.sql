-- Tarefas associadas a projetos
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,
    description TEXT,

    status TEXT NOT NULL DEFAULT 'todo'
        CHECK(status IN ('todo', 'in_progress', 'done')),

    priority TEXT NOT NULL DEFAULT 'medium'
        CHECK(priority IN ('low', 'medium', 'high')),

    due_date TEXT,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,

    CHECK(
        (status = 'done' AND completed_at IS NOT NULL)
        OR (status != 'done' AND completed_at IS NULL)
    )
);

-- Índices para consultas por projeto, status/prazo e atividades recentes
CREATE INDEX IF NOT EXISTS idx_tasks_project
    ON tasks(project_id);

CREATE INDEX IF NOT EXISTS idx_tasks_status_due
    ON tasks(status, due_date);

CREATE INDEX IF NOT EXISTS idx_tasks_updated
    ON tasks(updated_at DESC);
