CREATE TABLE IF NOT EXISTS note_links (
    source_note_id TEXT NOT NULL REFERENCES notes(id)
        ON DELETE CASCADE,
    target_note_id TEXT REFERENCES notes(id)
        ON DELETE SET NULL,
    target_key TEXT NOT NULL,
    occurrence INTEGER NOT NULL CHECK(occurrence >= 0),

    PRIMARY KEY (source_note_id, target_key, occurrence)
);

CREATE INDEX IF NOT EXISTS idx_note_links_target_source
    ON note_links(target_note_id, source_note_id);
