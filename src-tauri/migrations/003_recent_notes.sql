CREATE TABLE IF NOT EXISTS recent_notes (
    note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
    opened_at TEXT NOT NULL,
    opened_order INTEGER NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_recent_notes_order
    ON recent_notes(opened_order DESC);
