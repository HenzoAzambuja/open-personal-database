-- Pastas
CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,

    parent_id TEXT REFERENCES folders(id)
        ON DELETE SET NULL,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Notas
CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    folder_id TEXT REFERENCES folders(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',

    is_favorite INTEGER NOT NULL DEFAULT 0,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Projetos
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK(status IN ('active', 'paused', 'completed', 'archived')),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Relacionamento entre projetos e notas
CREATE TABLE IF NOT EXISTS project_notes (
    project_id TEXT NOT NULL REFERENCES projects(id)
        ON DELETE CASCADE,

    note_id TEXT NOT NULL REFERENCES notes(id)
        ON DELETE CASCADE,

    PRIMARY KEY (project_id, note_id)
);

-- Tags
CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color TEXT
);

-- Relacionamento entre notas e tags
CREATE TABLE IF NOT EXISTS note_tags (
    note_id TEXT NOT NULL REFERENCES notes(id)
        ON DELETE CASCADE,

    tag_id TEXT NOT NULL REFERENCES tags(id)
        ON DELETE CASCADE,

    PRIMARY KEY (note_id, tag_id)
);

-- Anexos
CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,

    note_id TEXT NOT NULL REFERENCES notes(id)
        ON DELETE CASCADE,

    filename TEXT NOT NULL,
    file_path TEXT NOT NULL,
    mime_type TEXT,
    size_bytes INTEGER,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_notes_folder
    ON notes(folder_id);

CREATE INDEX IF NOT EXISTS idx_notes_updated
    ON notes(updated_at);

CREATE INDEX IF NOT EXISTS idx_attachments_note
    ON attachments(note_id);