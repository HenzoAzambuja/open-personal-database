CREATE TABLE search_entity_rows (
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    search_rowid INTEGER NOT NULL UNIQUE,
    PRIMARY KEY (entity_type, entity_id)
);

INSERT INTO search_entity_rows (entity_type, entity_id, search_rowid)
SELECT entity_type, entity_id, rowid FROM search_index;

DROP TRIGGER search_notes_insert;
DROP TRIGGER search_notes_update;
DROP TRIGGER search_notes_delete;
CREATE TRIGGER search_notes_insert AFTER INSERT ON notes BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('note', new.id, new.title, new.content, '');
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('note', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_notes_update AFTER UPDATE OF title, content ON notes BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'note' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'note' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('note', new.id, new.title, new.content, '');
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('note', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_notes_delete AFTER DELETE ON notes BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'note' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'note' AND entity_id = old.id;
END;

DROP TRIGGER search_folders_insert;
DROP TRIGGER search_folders_update;
DROP TRIGGER search_folders_delete;
CREATE TRIGGER search_folders_insert AFTER INSERT ON folders BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('folder', new.id, new.name, '', '');
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('folder', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_folders_update AFTER UPDATE OF name ON folders BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'folder' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'folder' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('folder', new.id, new.name, '', '');
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('folder', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_folders_delete AFTER DELETE ON folders BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'folder' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'folder' AND entity_id = old.id;
END;

DROP TRIGGER search_projects_insert;
DROP TRIGGER search_projects_update;
DROP TRIGGER search_projects_delete;
CREATE TRIGGER search_projects_insert AFTER INSERT ON projects BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('project', new.id, new.name, COALESCE(new.description, ''), new.status);
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('project', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_projects_update AFTER UPDATE OF name, description, status ON projects BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'project' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'project' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('project', new.id, new.name, COALESCE(new.description, ''), new.status);
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('project', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_projects_delete AFTER DELETE ON projects BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'project' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'project' AND entity_id = old.id;
END;

DROP TRIGGER search_tasks_insert;
DROP TRIGGER search_tasks_update;
DROP TRIGGER search_tasks_delete;
CREATE TRIGGER search_tasks_insert AFTER INSERT ON tasks BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('task', new.id, new.title, COALESCE(new.description, ''), new.status || ' ' || new.priority);
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('task', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_tasks_update AFTER UPDATE OF title, description, status, priority ON tasks BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'task' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'task' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('task', new.id, new.title, COALESCE(new.description, ''), new.status || ' ' || new.priority);
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('task', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_tasks_delete AFTER DELETE ON tasks BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'task' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'task' AND entity_id = old.id;
END;

DROP TRIGGER search_tags_insert;
DROP TRIGGER search_tags_update;
DROP TRIGGER search_tags_delete;
CREATE TRIGGER search_tags_insert AFTER INSERT ON tags BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('tag', new.id, new.name, '', '');
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('tag', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_tags_update AFTER UPDATE OF name ON tags BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'tag' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'tag' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('tag', new.id, new.name, '', '');
    INSERT INTO search_entity_rows(entity_type, entity_id, search_rowid)
    VALUES ('tag', new.id, last_insert_rowid());
END;
CREATE TRIGGER search_tags_delete AFTER DELETE ON tags BEGIN
    DELETE FROM search_index WHERE rowid = (SELECT search_rowid FROM search_entity_rows WHERE entity_type = 'tag' AND entity_id = old.id);
    DELETE FROM search_entity_rows WHERE entity_type = 'tag' AND entity_id = old.id;
END;
