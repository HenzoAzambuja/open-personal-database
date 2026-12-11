CREATE VIRTUAL TABLE search_index USING fts5(
    entity_type UNINDEXED,
    entity_id UNINDEXED,
    title,
    body,
    metadata,
    tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER search_notes_insert AFTER INSERT ON notes BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('note', new.id, new.title, new.content, '');
END;
CREATE TRIGGER search_notes_update AFTER UPDATE OF title, content ON notes BEGIN
    DELETE FROM search_index WHERE entity_type = 'note' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('note', new.id, new.title, new.content, '');
END;
CREATE TRIGGER search_notes_delete AFTER DELETE ON notes BEGIN
    DELETE FROM search_index WHERE entity_type = 'note' AND entity_id = old.id;
END;

CREATE TRIGGER search_folders_insert AFTER INSERT ON folders BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('folder', new.id, new.name, '', '');
END;
CREATE TRIGGER search_folders_update AFTER UPDATE OF name ON folders BEGIN
    DELETE FROM search_index WHERE entity_type = 'folder' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('folder', new.id, new.name, '', '');
END;
CREATE TRIGGER search_folders_delete AFTER DELETE ON folders BEGIN
    DELETE FROM search_index WHERE entity_type = 'folder' AND entity_id = old.id;
END;

CREATE TRIGGER search_projects_insert AFTER INSERT ON projects BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('project', new.id, new.name, COALESCE(new.description, ''), new.status);
END;
CREATE TRIGGER search_projects_update AFTER UPDATE OF name, description, status ON projects BEGIN
    DELETE FROM search_index WHERE entity_type = 'project' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('project', new.id, new.name, COALESCE(new.description, ''), new.status);
END;
CREATE TRIGGER search_projects_delete AFTER DELETE ON projects BEGIN
    DELETE FROM search_index WHERE entity_type = 'project' AND entity_id = old.id;
END;

CREATE TRIGGER search_tasks_insert AFTER INSERT ON tasks BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('task', new.id, new.title, COALESCE(new.description, ''), new.status || ' ' || new.priority);
END;
CREATE TRIGGER search_tasks_update AFTER UPDATE OF title, description, status, priority ON tasks BEGIN
    DELETE FROM search_index WHERE entity_type = 'task' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('task', new.id, new.title, COALESCE(new.description, ''), new.status || ' ' || new.priority);
END;
CREATE TRIGGER search_tasks_delete AFTER DELETE ON tasks BEGIN
    DELETE FROM search_index WHERE entity_type = 'task' AND entity_id = old.id;
END;

CREATE TRIGGER search_tags_insert AFTER INSERT ON tags BEGIN
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('tag', new.id, new.name, '', '');
END;
CREATE TRIGGER search_tags_update AFTER UPDATE OF name ON tags BEGIN
    DELETE FROM search_index WHERE entity_type = 'tag' AND entity_id = old.id;
    INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
    VALUES ('tag', new.id, new.name, '', '');
END;
CREATE TRIGGER search_tags_delete AFTER DELETE ON tags BEGIN
    DELETE FROM search_index WHERE entity_type = 'tag' AND entity_id = old.id;
END;

INSERT INTO search_index(entity_type, entity_id, title, body, metadata)
SELECT 'note', id, title, content, '' FROM notes
UNION ALL SELECT 'folder', id, name, '', '' FROM folders
UNION ALL SELECT 'project', id, name, COALESCE(description, ''), status FROM projects
UNION ALL SELECT 'task', id, title, COALESCE(description, ''), status || ' ' || priority FROM tasks
UNION ALL SELECT 'tag', id, name, '', '' FROM tags;
