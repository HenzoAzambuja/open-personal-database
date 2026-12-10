CREATE INDEX IF NOT EXISTS idx_folders_parent
    ON folders(parent_id);

CREATE INDEX IF NOT EXISTS idx_project_notes_note
    ON project_notes(note_id);

CREATE INDEX IF NOT EXISTS idx_note_tags_tag
    ON note_tags(tag_id);

CREATE INDEX IF NOT EXISTS idx_attachments_note_created
    ON attachments(note_id, created_at);
