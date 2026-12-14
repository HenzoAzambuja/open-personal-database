use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use crate::{
    models::{
        note::{Note, NoteSearchResult},
        note_link::NoteLinkResolution,
    },
    repositories::search_repository,
};

#[derive(Debug)]
struct ParsedWikiLink {
    target_key: Option<String>,
    occurrence: i64,
    stable_id: Option<String>,
}

fn normalize_title(title: &str) -> String {
    title.trim().to_lowercase()
}

fn stable_note_id(target: &str) -> Option<String> {
    let target = target.trim();
    let prefix = target.get(..5)?;
    if !prefix.eq_ignore_ascii_case("note:") {
        return None;
    }
    Uuid::parse_str(&target[5..])
        .ok()
        .map(|uuid| uuid.to_string())
}

fn parse_wiki_links(content: &str) -> Vec<ParsedWikiLink> {
    let mut links = Vec::new();
    let mut occurrences = HashMap::<String, i64>::new();
    let mut remaining = content;

    while let Some(open) = remaining.find("[[") {
        let target_content = &remaining[open + 2..];
        let Some(close) = target_content.find("]]") else {
            break;
        };
        let target = target_content[..close].trim().to_string();
        if !target.is_empty() {
            let stable_id = stable_note_id(&target);
            let (target_key, occurrence) = if stable_id.is_some() {
                (None, 0)
            } else {
                let key = normalize_title(&target);
                let occurrence = occurrences.entry(key.clone()).or_insert(0);
                let index = *occurrence;
                *occurrence += 1;
                (Some(key), index)
            };
            links.push(ParsedWikiLink {
                target_key,
                occurrence,
                stable_id,
            });
        }
        remaining = &target_content[close + 2..];
    }

    links
}

fn title_index_from_connection(
    connection: &Connection,
) -> rusqlite::Result<HashMap<String, Vec<String>>> {
    let mut statement = connection.prepare("SELECT id, title FROM notes")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut titles = HashMap::<String, Vec<String>>::new();
    for row in rows {
        let (id, title) = row?;
        let key = normalize_title(&title);
        if !key.is_empty() {
            titles.entry(key).or_default().push(id);
        }
    }
    Ok(titles)
}

fn map_search_result(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteSearchResult> {
    Ok(NoteSearchResult {
        id: row.get(0)?,
        title: row.get(1)?,
        folder_id: row.get(2)?,
        is_favorite: row.get::<_, i64>(3)? != 0,
        updated_at: row.get(4)?,
        snippet: row.get(5)?,
    })
}

fn map_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
    Ok(Note {
        id: row.get(0)?,
        folder_id: row.get(1)?,
        title: row.get(2)?,
        content: row.get(3)?,
        is_favorite: row.get::<_, i64>(4)? != 0,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

pub fn list(connection: &Connection) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes ORDER BY updated_at DESC, title COLLATE NOCASE",
    )?;
    statement.query_map([], map_note)?.collect()
}

pub fn get(connection: &Connection, id: &str) -> rusqlite::Result<Option<Note>> {
    connection
        .query_row(
            "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
             FROM notes WHERE id = ?1",
            [id],
            map_note,
        )
        .optional()
}

pub fn backlinks(
    connection: &Connection,
    target_id: &str,
    target_title: &str,
) -> rusqlite::Result<Vec<Note>> {
    let titles = title_index_from_connection(connection)?;
    let mut mappings = HashMap::<(String, String, i64), Option<String>>::new();
    let normalized_target_title = normalize_title(target_title);
    let mut statement = connection.prepare(
        "SELECT source_note_id, target_key, occurrence, target_note_id FROM note_links
         WHERE target_note_id = ?1 OR target_key = ?2",
    )?;
    let rows = statement.query_map(params![target_id, normalized_target_title], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
            row.get::<_, Option<String>>(3)?,
        ))
    })?;
    for row in rows {
        let (source_id, key, occurrence, destination_id) = row?;
        mappings.insert((source_id, key, occurrence), destination_id);
    }

    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes
         WHERE id != ?1 AND instr(content, '[[') > 0
         ORDER BY title COLLATE NOCASE, id",
    )?;
    let candidates = statement
        .query_map([target_id], map_note)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut backlinks = Vec::new();
    for note in candidates {
        let linked = parse_wiki_links(&note.content).into_iter().any(|link| {
            if link.stable_id.as_deref() == Some(target_id) {
                return true;
            }
            let Some(key) = link.target_key else {
                return false;
            };
            let mapping_key = (note.id.clone(), key.clone(), link.occurrence);
            if let Some(mapped_id) = mappings.get(&mapping_key) {
                return mapped_id.as_deref() == Some(target_id);
            }
            key == normalized_target_title
                && titles
                    .get(&key)
                    .is_some_and(|matches| matches.len() == 1 && matches[0] == target_id)
        });
        if linked {
            backlinks.push(note);
        }
    }
    Ok(backlinks)
}

pub fn link_resolutions(
    connection: &Connection,
    source_note_id: &str,
) -> rusqlite::Result<Vec<NoteLinkResolution>> {
    let mut statement = connection.prepare(
        "SELECT target_key, occurrence, target_note_id
         FROM note_links WHERE source_note_id = ?1
         ORDER BY target_key, occurrence",
    )?;
    statement
        .query_map([source_note_id], |row| {
            Ok(NoteLinkResolution {
                target_key: row.get(0)?,
                occurrence: row.get(1)?,
                target_id: row.get(2)?,
            })
        })?
        .collect()
}

pub fn sync_title_links(
    connection: &Connection,
    source_note_id: &str,
    content: &str,
) -> rusqlite::Result<()> {
    let references = parse_wiki_links(content)
        .into_iter()
        .filter_map(|link| link.target_key.map(|key| (key, link.occurrence)))
        .collect::<Vec<_>>();
    if references.is_empty() {
        connection.execute(
            "DELETE FROM note_links WHERE source_note_id = ?1",
            [source_note_id],
        )?;
        return Ok(());
    }

    let previous: HashMap<(String, i64), Option<String>> = {
        let mut statement = connection.prepare(
            "SELECT target_key, occurrence, target_note_id
             FROM note_links WHERE source_note_id = ?1",
        )?;
        statement
            .query_map([source_note_id], |row| {
                Ok(((row.get(0)?, row.get(1)?), row.get(2)?))
            })?
            .collect::<rusqlite::Result<_>>()?
    };
    let titles = title_index_from_connection(connection)?;

    connection.execute(
        "DELETE FROM note_links WHERE source_note_id = ?1",
        [source_note_id],
    )?;
    for (key, occurrence) in references {
        let map_key = (key.clone(), occurrence);
        let target_id = match previous.get(&map_key) {
            Some(previous_target) => previous_target.clone(),
            None => titles
                .get(&key)
                .filter(|matches| matches.len() == 1)
                .and_then(|matches| matches.first().cloned()),
        };
        if previous.contains_key(&map_key) || target_id.is_some() {
            connection.execute(
                "INSERT INTO note_links (source_note_id, target_note_id, target_key, occurrence)
                 VALUES (?1, ?2, ?3, ?4)",
                params![source_note_id, target_id, key, occurrence],
            )?;
        }
    }
    Ok(())
}

pub fn resolve_unmapped_title_links(connection: &Connection) -> rusqlite::Result<()> {
    let titles = title_index_from_connection(connection)?;
    let mut mapped = HashSet::<(String, String, i64)>::new();
    let mut statement =
        connection.prepare("SELECT source_note_id, target_key, occurrence FROM note_links")?;
    let rows = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
    for row in rows {
        mapped.insert(row?);
    }

    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes WHERE instr(content, '[[') > 0",
    )?;
    let candidates = statement
        .query_map([], map_note)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for source in candidates {
        for link in parse_wiki_links(&source.content) {
            let Some(key) = link.target_key else {
                continue;
            };
            let map_key = (source.id.clone(), key.clone(), link.occurrence);
            if mapped.contains(&map_key) {
                continue;
            }
            let Some(matches) = titles.get(&key).filter(|matches| matches.len() == 1) else {
                continue;
            };
            let target_id = &matches[0];
            connection.execute(
                "INSERT INTO note_links (source_note_id, target_note_id, target_key, occurrence)
                 VALUES (?1, ?2, ?3, ?4)",
                params![source.id, target_id, key, link.occurrence],
            )?;
            mapped.insert(map_key);
        }
    }
    Ok(())
}

pub fn bind_title_links(
    connection: &Connection,
    source_note_id: &str,
    target_key: &str,
    target_note_id: &str,
    content: &str,
) -> rusqlite::Result<usize> {
    let normalized_key = normalize_title(target_key);
    let mut bound = 0;
    for link in parse_wiki_links(content) {
        if link.target_key.as_deref() != Some(normalized_key.as_str()) {
            continue;
        }
        connection.execute(
            "INSERT INTO note_links (source_note_id, target_note_id, target_key, occurrence)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(source_note_id, target_key, occurrence)
             DO UPDATE SET target_note_id = excluded.target_note_id",
            params![
                source_note_id,
                target_note_id,
                normalized_key,
                link.occurrence
            ],
        )?;
        bound += 1;
    }
    Ok(bound)
}

pub fn backfill_title_links(connection: &Connection) -> rusqlite::Result<()> {
    resolve_unmapped_title_links(connection)
}
pub fn recent(connection: &Connection) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.folder_id, n.title, n.content, n.is_favorite, n.created_at, n.updated_at
         FROM recent_notes r
         INNER JOIN notes n ON n.id = r.note_id
         ORDER BY r.opened_order DESC
         LIMIT 20",
    )?;
    statement.query_map([], map_note)?.collect()
}

pub fn record_opened(connection: &Connection, note_id: &str) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO recent_notes (note_id, opened_at, opened_order)
         VALUES (?1, strftime('%Y-%m-%d %H:%M:%f', 'now'),
                 COALESCE((SELECT MAX(opened_order) + 1 FROM recent_notes), 1))
         ON CONFLICT(note_id) DO UPDATE SET
             opened_at = excluded.opened_at,
             opened_order = excluded.opened_order",
        [note_id],
    )?;
    connection.execute(
        "DELETE FROM recent_notes
         WHERE note_id IN (
             SELECT note_id FROM recent_notes
             ORDER BY opened_order DESC
             LIMIT -1 OFFSET 20
         )",
        [],
    )?;
    Ok(())
}

pub fn search(connection: &Connection, query: &str) -> rusqlite::Result<Vec<NoteSearchResult>> {
    let query = query.trim();
    if query.is_empty() {
        let mut statement = connection.prepare(
            "SELECT id, title, folder_id, is_favorite, updated_at, substr(content, 1, 200)
             FROM notes ORDER BY updated_at DESC, title COLLATE NOCASE",
        )?;
        return statement.query_map([], map_search_result)?.collect();
    }
    let Some(match_query) = search_repository::normalize_query(query) else {
        return Ok(Vec::new());
    };
    let mut statement = connection.prepare(
        "WITH matches AS (
             SELECT rowid, entity_id,
                    snippet(search_index, 3, '<mark>', '</mark>', ' … ', 18) AS snippet
             FROM search_index
             WHERE search_index MATCH ?1 AND entity_type = 'note'
         )
         SELECT n.id, n.title, n.folder_id, n.is_favorite, n.updated_at, m.snippet
         FROM matches m
         INNER JOIN search_entity_rows r
             ON r.search_rowid = m.rowid
            AND r.entity_type = 'note'
            AND r.entity_id = m.entity_id
         INNER JOIN notes n ON n.id = r.entity_id
         ORDER BY n.updated_at DESC, n.title COLLATE NOCASE",
    )?;
    statement
        .query_map([match_query], map_search_result)?
        .collect()
}

pub fn favorites(connection: &Connection) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT id, folder_id, title, content, is_favorite, created_at, updated_at
         FROM notes WHERE is_favorite = 1 ORDER BY updated_at DESC",
    )?;
    statement.query_map([], map_note)?.collect()
}

pub fn in_project(connection: &Connection, project_id: &str) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.folder_id, n.title, n.content, n.is_favorite, n.created_at, n.updated_at
         FROM notes n INNER JOIN project_notes pn ON pn.note_id = n.id
         WHERE pn.project_id = ?1 ORDER BY n.updated_at DESC",
    )?;
    statement.query_map([project_id], map_note)?.collect()
}

pub fn with_tag(connection: &Connection, tag_id: &str) -> rusqlite::Result<Vec<Note>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.folder_id, n.title, n.content, n.is_favorite, n.created_at, n.updated_at
         FROM notes n INNER JOIN note_tags nt ON nt.note_id = n.id
         WHERE nt.tag_id = ?1 ORDER BY n.updated_at DESC",
    )?;
    statement.query_map([tag_id], map_note)?.collect()
}

pub fn project_ids(connection: &Connection, note_id: &str) -> rusqlite::Result<Vec<String>> {
    let mut statement =
        connection.prepare("SELECT project_id FROM project_notes WHERE note_id = ?1")?;
    statement.query_map([note_id], |row| row.get(0))?.collect()
}

pub fn tag_ids(connection: &Connection, note_id: &str) -> rusqlite::Result<Vec<String>> {
    let mut statement = connection.prepare("SELECT tag_id FROM note_tags WHERE note_id = ?1")?;
    statement.query_map([note_id], |row| row.get(0))?.collect()
}

pub fn create(
    connection: &Connection,
    id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &str,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO notes (id, folder_id, title, content) VALUES (?1, ?2, ?3, ?4)",
        params![id, folder_id, title, content],
    )?;
    Ok(())
}

pub fn update(
    connection: &Connection,
    id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &str,
) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE notes SET folder_id = ?2, title = ?3, content = ?4,
         updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
        params![id, folder_id, title, content],
    )? > 0)
}

pub fn set_favorite(connection: &Connection, id: &str, favorite: bool) -> rusqlite::Result<bool> {
    Ok(connection.execute(
        "UPDATE notes SET is_favorite = ?2, updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
        params![id, i64::from(favorite)],
    )? > 0)
}

pub fn delete(connection: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(connection.execute("DELETE FROM notes WHERE id = ?1", [id])? > 0)
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::{
        backfill_title_links, backlinks, bind_title_links, create, delete, get, link_resolutions,
        recent, record_opened, search, set_favorite, sync_title_links, update,
    };
    use crate::{
        database::AppDatabase,
        models::{attachment::Attachment, note::NoteSearchResult},
        repositories::{attachment_repository, project_repository, tag_repository},
    };

    fn install_test_schema(connection: &Connection) {
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("apply initial schema");
        connection
            .execute_batch(include_str!("../../migrations/002_query_indexes.sql"))
            .expect("apply index schema");
        connection
            .execute_batch(include_str!("../../migrations/003_recent_notes.sql"))
            .expect("apply recent notes schema");
        connection
            .execute_batch(include_str!("../../migrations/006_note_links.sql"))
            .expect("apply note link schema");
    }

    fn test_connection() -> Connection {
        let connection = Connection::open_in_memory().expect("in-memory database");
        install_test_schema(&connection);
        connection
    }

    fn search_connection() -> Connection {
        let mut connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("apply all migrations");
        connection
    }

    fn ids(results: &[NoteSearchResult]) -> Vec<&str> {
        results.iter().map(|result| result.id.as_str()).collect()
    }

    #[test]
    fn deleting_note_cascades_project_tag_and_attachment_records() {
        let connection = test_connection();
        create(&connection, "note-id", None, "Note", "").expect("create note");
        project_repository::create(&connection, "project-id", "Project", None, "active")
            .expect("create project");
        tag_repository::create(&connection, "tag-id", "Tag", None).expect("create tag");
        project_repository::associate(&connection, "project-id", "note-id")
            .expect("associate project");
        tag_repository::associate(&connection, "note-id", "tag-id").expect("associate tag");
        attachment_repository::create(
            &connection,
            &Attachment {
                id: "attachment-id".to_string(),
                note_id: "note-id".to_string(),
                filename: "file.pdf".to_string(),
                file_path: "attachments/file".to_string(),
                mime_type: Some("application/pdf".to_string()),
                size_bytes: Some(12),
                created_at: String::new(),
            },
        )
        .expect("create attachment");

        assert!(delete(&connection, "note-id").expect("delete note"));
        let remaining: i64 = connection
            .query_row(
                "SELECT (SELECT count(*) FROM project_notes)
                      + (SELECT count(*) FROM note_tags)
                      + (SELECT count(*) FROM attachments)",
                [],
                |row| row.get(0),
            )
            .expect("count cascaded records");
        assert_eq!(remaining, 0);
    }

    #[test]
    fn backlinks_find_stable_and_legacy_links_once_and_exclude_self() {
        let connection = test_connection();
        let target_id = "2eb8ca5c-836a-4a56-b7db-88ca6a73313a";
        create(&connection, target_id, None, "Java", "").expect("create target");
        create(
            &connection,
            "stable-source",
            None,
            "Spring Boot",
            "[[note:2eb8ca5c-836a-4a56-b7db-88ca6a73313a]] [[note:2eb8ca5c-836a-4a56-b7db-88ca6a73313a]]",
        )
        .expect("create stable source");
        create(
            &connection,
            "legacy-source",
            None,
            "POO",
            "ReferÃªncia: [[jAvA]]",
        )
        .expect("create legacy source");
        create(&connection, "self-source", None, "Self", "[[Self]]").expect("create self source");

        let linked = backlinks(&connection, target_id, "Java").expect("load backlinks");
        assert_eq!(
            linked
                .iter()
                .map(|note| note.id.as_str())
                .collect::<Vec<_>>(),
            vec!["legacy-source", "stable-source"]
        );

        update(&connection, target_id, None, "Renamed Java", "").expect("rename target");
        assert_eq!(
            backlinks(&connection, target_id, "Renamed Java")
                .expect("load backlinks after rename")
                .iter()
                .map(|note| note.id.as_str())
                .collect::<Vec<_>>(),
            vec!["stable-source"]
        );
    }

    #[test]
    fn backlinks_match_legacy_titles_with_unicode_case_folding() {
        let connection = test_connection();
        create(&connection, "target", None, "Coração", "").expect("create target");
        create(
            &connection,
            "source",
            None,
            "Source",
            "Referência: [[CORAÇÃO]]",
        )
        .expect("create source");

        assert_eq!(
            backlinks(&connection, "target", "Coração").expect("load unicode title backlink")[0].id,
            "source"
        );
    }

    #[test]
    fn backlinks_follow_content_edits_and_disappear_when_source_is_deleted() {
        let connection = test_connection();
        let target_a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        let target_b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
        create(&connection, target_a, None, "A", "").expect("create A");
        create(&connection, target_b, None, "B", "").expect("create B");
        create(
            &connection,
            "source",
            None,
            "Source",
            "[[note:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa]]",
        )
        .expect("create source");

        assert_eq!(
            backlinks(&connection, target_a, "A")
                .expect("load initial backlink")
                .len(),
            1
        );
        update(
            &connection,
            "source",
            None,
            "Source",
            "[[note:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb]]",
        )
        .expect("change source content");
        assert!(
            backlinks(&connection, target_a, "A")
                .expect("load removed backlink")
                .is_empty()
        );
        assert_eq!(
            backlinks(&connection, target_b, "B").expect("load added backlink")[0].id,
            "source"
        );
        delete(&connection, "source").expect("delete source");
        assert!(
            backlinks(&connection, target_b, "B")
                .expect("load backlinks after source deletion")
                .is_empty()
        );
    }

    #[test]
    fn title_links_keep_uuid_identity_across_rename_and_do_not_retarget_after_delete() {
        let connection = test_connection();
        let target_id = "2eb8ca5c-836a-4a56-b7db-88ca6a73313a";
        let replacement_id = "56fa1443-0e93-4b3d-92ee-f926eb074a90";
        let source_content = "Referência [[ Coração SQL ]] e [[CORAÇÃO SQL]].";
        create(&connection, target_id, None, "Coração SQL", "").expect("create target");
        create(&connection, "source", None, "Source", source_content).expect("create source");
        sync_title_links(&connection, "source", source_content).expect("resolve title links");

        let resolutions = link_resolutions(&connection, "source").expect("load resolutions");
        assert_eq!(resolutions.len(), 2);
        assert!(
            resolutions
                .iter()
                .all(|link| link.target_id.as_deref() == Some(target_id))
        );
        assert_eq!(
            backlinks(&connection, target_id, "Coração SQL")
                .expect("load backlinks")
                .iter()
                .map(|note| note.id.as_str())
                .collect::<Vec<_>>(),
            vec!["source"]
        );

        update(&connection, target_id, None, "Banco de Dados", "").expect("rename target");
        assert_eq!(
            backlinks(&connection, target_id, "Banco de Dados")
                .expect("load backlinks after rename")[0]
                .id,
            "source"
        );
        assert_eq!(
            get(&connection, "source")
                .expect("load source")
                .unwrap()
                .content,
            source_content
        );

        assert!(delete(&connection, target_id).expect("delete target"));
        create(&connection, replacement_id, None, "Coração SQL", "").expect("create replacement");
        backfill_title_links(&connection).expect("resolve only unmapped links");
        assert!(
            backlinks(&connection, replacement_id, "Coração SQL")
                .expect("load replacement backlinks")
                .is_empty()
        );
        assert!(
            link_resolutions(&connection, "source")
                .expect("load deleted target markers")
                .iter()
                .all(|link| link.target_id.is_none())
        );
    }

    #[test]
    fn duplicate_title_links_require_explicit_binding_and_deduplicate_backlinks() {
        let connection = test_connection();
        let first_id = "2eb8ca5c-836a-4a56-b7db-88ca6a73313a";
        let second_id = "56fa1443-0e93-4b3d-92ee-f926eb074a90";
        let content = "[[PostgreSQL]] and [[ PostgreSQL ]].";
        create(&connection, first_id, None, "PostgreSQL", "").expect("create first duplicate");
        create(&connection, second_id, None, "PostgreSQL", "").expect("create second duplicate");
        create(&connection, "source", None, "Source", content).expect("create source");
        sync_title_links(&connection, "source", content).expect("sync ambiguous title links");

        assert!(
            link_resolutions(&connection, "source")
                .expect("load unresolved links")
                .is_empty()
        );
        assert!(
            backlinks(&connection, first_id, "PostgreSQL")
                .expect("first backlinks")
                .is_empty()
        );
        assert!(
            backlinks(&connection, second_id, "PostgreSQL")
                .expect("second backlinks")
                .is_empty()
        );

        assert_eq!(
            bind_title_links(&connection, "source", "PostgreSQL", second_id, content)
                .expect("bind duplicate references"),
            2
        );
        assert_eq!(
            backlinks(&connection, first_id, "PostgreSQL")
                .expect("first backlinks after binding")
                .len(),
            0
        );
        assert_eq!(
            backlinks(&connection, second_id, "PostgreSQL")
                .expect("second backlinks after binding")
                .iter()
                .map(|note| note.id.as_str())
                .collect::<Vec<_>>(),
            vec!["source"]
        );
    }

    #[test]
    fn migration_backfills_unique_legacy_title_links_for_rename_stability() {
        let connection = test_connection();
        let target_id = "2eb8ca5c-836a-4a56-b7db-88ca6a73313a";
        create(&connection, target_id, None, "Coração SQL", "").expect("create target");
        create(
            &connection,
            "legacy-source",
            None,
            "Legacy source",
            "Referência: [[ coração sql ]].",
        )
        .expect("create legacy source");

        backfill_title_links(&connection).expect("backfill legacy links");
        assert_eq!(
            link_resolutions(&connection, "legacy-source").expect("load backfilled link")[0]
                .target_id
                .as_deref(),
            Some(target_id)
        );
        update(&connection, target_id, None, "Banco SQL", "").expect("rename target");
        assert_eq!(
            backlinks(&connection, target_id, "Banco SQL").expect("load backfilled backlink")[0].id,
            "legacy-source"
        );
    }

    #[test]
    fn recent_notes_move_to_front_are_limited_and_cascade_on_delete() {
        let connection = test_connection();
        for index in 0..21 {
            let id = format!("note-{index}");
            create(&connection, &id, None, &id, "").expect("create recent note");
            record_opened(&connection, &id).expect("record note open");
        }
        record_opened(&connection, "note-0").expect("reopen oldest note");

        let items = recent(&connection).expect("load recent notes");
        assert_eq!(items.len(), 20);
        assert_eq!(items[0].id, "note-0");
        assert!(!items.iter().any(|note| note.id == "note-1"));

        delete(&connection, "note-0").expect("delete recent note");
        assert!(
            recent(&connection)
                .expect("load recents after delete")
                .iter()
                .all(|note| note.id != "note-0")
        );
    }

    #[test]
    fn recent_notes_persist_after_reopening_the_database() {
        let path =
            std::env::temp_dir().join(format!("opd-recents-test-{}.sqlite3", uuid::Uuid::new_v4()));
        {
            let connection = Connection::open(&path).expect("open persistent test database");
            install_test_schema(&connection);
            create(&connection, "persistent-note", None, "Persistent", "")
                .expect("create persistent note");
            record_opened(&connection, "persistent-note").expect("record note open");
        }
        {
            let connection = Connection::open(&path).expect("reopen persistent test database");
            let items = recent(&connection).expect("load recent notes after reopening");
            assert_eq!(items.len(), 1);
            assert_eq!(items[0].id, "persistent-note");
        }
        std::fs::remove_file(path).expect("remove persistent test database");
    }

    #[test]
    fn search_matches_note_title_and_content() {
        let connection = search_connection();
        create(
            &connection,
            "title-match",
            None,
            "Banco de Dados",
            "Conteúdo introdutório",
        )
        .expect("create title match");
        create(
            &connection,
            "content-match",
            None,
            "Guia",
            "Introdução ao SQLite e índices",
        )
        .expect("create content match");
        create(&connection, "unrelated", None, "Culinária", "Receitas")
            .expect("create unrelated note");

        let title_results = search(&connection, "Banco").expect("search by title");
        assert_eq!(ids(&title_results), vec!["title-match"]);
        assert_eq!(title_results[0].title, "Banco de Dados");
        assert_eq!(title_results[0].folder_id, None);
        assert!(!title_results[0].is_favorite);
        assert!(!title_results[0].updated_at.is_empty());

        let content_results = search(&connection, "SQLite").expect("search by content");
        assert_eq!(ids(&content_results), vec!["content-match"]);
        assert_eq!(content_results[0].title, "Guia");
        assert!(content_results[0].snippet.contains("<mark>SQLite</mark>"));
    }

    #[test]
    fn search_matches_multiple_terms_across_title_and_content() {
        let connection = search_connection();
        create(
            &connection,
            "both",
            None,
            "Banco relacional",
            "Conteúdo sobre SQLite e índices",
        )
        .expect("create matching note");
        create(&connection, "single", None, "Banco", "Apenas um termo")
            .expect("create single term note");

        assert_eq!(
            ids(&search(&connection, "banco SQLite").expect("search multiple terms")),
            vec!["both"]
        );
        assert_eq!(
            ids(&search(&connection, "SQLITE banco").expect("search reversed terms")),
            vec!["both"]
        );
    }

    #[test]
    fn search_is_accent_insensitive_for_title_and_content() {
        let connection = search_connection();
        create(
            &connection,
            "accented",
            None,
            "Coração",
            "Introdução à programação",
        )
        .expect("create accented note");

        assert_eq!(
            ids(&search(&connection, "coracao").expect("search unaccented title")),
            vec!["accented"]
        );
        assert_eq!(
            ids(&search(&connection, "coração").expect("search accented title")),
            vec!["accented"]
        );
        assert_eq!(
            ids(&search(&connection, "introducao programacao").expect("search unaccented content")),
            vec!["accented"]
        );
    }

    #[test]
    fn search_handles_fts_operators_and_special_characters_safely() {
        let connection = search_connection();
        create(&connection, "safe", None, "Coração", "conteúdo").expect("create note");

        assert!(
            search(&connection, "\" OR *")
                .expect("search operator-like query")
                .is_empty()
        );
        assert!(
            search(&connection, "!!! ---")
                .expect("search punctuation-only query")
                .is_empty()
        );
        assert!(
            search(&connection, "%_")
                .expect("search wildcard-like query")
                .is_empty()
        );
        assert_eq!(
            ids(&search(&connection, "\"Coração\"").expect("search quoted term")),
            vec!["safe"]
        );
    }

    #[test]
    fn search_lists_all_notes_for_empty_queries_and_handles_termless_queries() {
        let connection = search_connection();
        create(&connection, "note", None, "Nota", "conteúdo").expect("create note");

        let empty_results = search(&connection, "").expect("empty query");
        assert_eq!(ids(&empty_results), vec!["note"]);
        assert_eq!(empty_results[0].title, "Nota");
        assert_eq!(empty_results[0].folder_id, None);
        assert!(!empty_results[0].is_favorite);
        assert_eq!(empty_results[0].snippet, "conteúdo");
        assert_eq!(
            ids(&search(&connection, "   ").expect("blank query")),
            vec!["note"]
        );
        assert!(
            search(&connection, "!!!")
                .expect("termless query")
                .is_empty()
        );
    }

    #[test]
    fn search_excludes_deleted_notes_and_removes_their_mapping() {
        let connection = search_connection();
        create(
            &connection,
            "removed",
            None,
            "Nota temporária",
            "conteúdo exclusivo",
        )
        .expect("create note");
        assert_eq!(
            ids(&search(&connection, "temporaria").expect("search before delete")),
            vec!["removed"]
        );

        assert!(delete(&connection, "removed").expect("delete note"));
        assert!(
            search(&connection, "temporaria")
                .expect("search title after delete")
                .is_empty()
        );
        assert!(
            search(&connection, "exclusivo")
                .expect("search content after delete")
                .is_empty()
        );
        let mapping: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM search_entity_rows
                 WHERE entity_type = 'note' AND entity_id = 'removed'",
                [],
                |row| row.get(0),
            )
            .expect("count mapping rows");
        assert_eq!(mapping, 0);
    }

    #[test]
    fn search_reflects_note_title_and_content_updates() {
        let connection = search_connection();
        create(
            &connection,
            "updated",
            None,
            "Original",
            "primeiro conteúdo",
        )
        .expect("create note");
        assert_eq!(
            ids(&search(&connection, "original").expect("search old title")),
            vec!["updated"]
        );
        assert_eq!(
            ids(&search(&connection, "primeiro").expect("search old content")),
            vec!["updated"]
        );

        update(
            &connection,
            "updated",
            None,
            "Atualizada",
            "segundo conteúdo",
        )
        .expect("update note");

        assert!(
            search(&connection, "original")
                .expect("search old title after update")
                .is_empty()
        );
        assert!(
            search(&connection, "primeiro")
                .expect("search old content after update")
                .is_empty()
        );
        assert_eq!(
            ids(&search(&connection, "atualizada").expect("search new title")),
            vec!["updated"]
        );
        assert_eq!(
            ids(&search(&connection, "segundo").expect("search new content")),
            vec!["updated"]
        );
    }

    #[test]
    fn search_isolates_note_results_from_other_indexed_entities() {
        let connection = search_connection();
        connection
            .execute(
                "INSERT INTO folders(id, name) VALUES ('folder', 'Termo compartilhado')",
                [],
            )
            .expect("insert folder");
        connection
            .execute(
                "INSERT INTO projects(id, name, description)
                 VALUES ('project', 'Termo compartilhado', 'Descrição do projeto')",
                [],
            )
            .expect("insert project");
        connection
            .execute(
                "INSERT INTO tags(id, name) VALUES ('tag', 'Termo compartilhado')",
                [],
            )
            .expect("insert tag");
        connection
            .execute(
                "INSERT INTO tasks(id, project_id, title, description)
                 VALUES ('task', 'project', 'Termo compartilhado', 'Descrição da tarefa')",
                [],
            )
            .expect("insert task");
        create(
            &connection,
            "note",
            None,
            "Termo compartilhado",
            "Conteúdo da nota",
        )
        .expect("create note");

        assert_eq!(
            ids(&search(&connection, "compartilhado").expect("search shared term")),
            vec!["note"]
        );
        assert!(
            search(&connection, "tarefa")
                .expect("search task-only term")
                .is_empty()
        );
    }

    #[test]
    fn search_preserves_updated_at_descending_order() {
        let connection = search_connection();
        create(&connection, "older", None, "Alvo antigo", "").expect("create older note");
        create(&connection, "newer", None, "Alvo novo", "").expect("create newer note");
        connection
            .execute(
                "UPDATE notes SET updated_at = '2025-01-01 00:00:00' WHERE id = 'older'",
                [],
            )
            .expect("set older timestamp");
        connection
            .execute(
                "UPDATE notes SET updated_at = '2025-01-02 00:00:00' WHERE id = 'newer'",
                [],
            )
            .expect("set newer timestamp");

        assert_eq!(
            ids(&search(&connection, "alvo").expect("search ordered notes")),
            vec!["newer", "older"]
        );
    }

    #[test]
    fn search_uses_title_as_tie_breaker_for_equal_updated_at() {
        let connection = search_connection();
        create(&connection, "zeta", None, "Alvo zeta", "").expect("create zeta note");
        create(&connection, "alpha", None, "Alvo Alpha", "").expect("create alpha note");
        create(&connection, "beta", None, "Alvo beta", "").expect("create beta note");
        connection
            .execute("UPDATE notes SET updated_at = '2025-01-01 00:00:00'", [])
            .expect("set equal timestamps");

        assert_eq!(
            ids(&search(&connection, "alvo").expect("search notes with equal timestamps")),
            vec!["alpha", "beta", "zeta"]
        );
    }

    #[test]
    fn search_returns_summary_without_content_for_large_notes() {
        let connection = search_connection();
        connection
            .execute(
                "INSERT INTO folders(id, name) VALUES ('folder', 'Pasta')",
                [],
            )
            .expect("insert folder");
        let large_content = format!(
            "{} alvo {}",
            "palavra ".repeat(20_000),
            "palavra ".repeat(20_000)
        );
        create(
            &connection,
            "large",
            Some("folder"),
            "Nota grande",
            &large_content,
        )
        .expect("create large note");
        assert!(set_favorite(&connection, "large", true).expect("favorite large note"));

        let results = search(&connection, "alvo").expect("search large note by content");
        assert_eq!(ids(&results), vec!["large"]);
        assert_eq!(results[0].title, "Nota grande");
        assert_eq!(results[0].folder_id.as_deref(), Some("folder"));
        assert!(results[0].is_favorite);
        assert!(results[0].snippet.contains("<mark>alvo</mark>"));
        assert!(results[0].snippet.len() < large_content.len());

        let serialized = serde_json::to_value(&results[0]).expect("serialize search result");
        let object = serialized.as_object().expect("serialized result object");
        assert!(!object.contains_key("content"));
        assert!(!object.contains_key("created_at"));
        let mut keys = object.keys().map(String::as_str).collect::<Vec<_>>();
        keys.sort();
        assert_eq!(
            keys,
            vec![
                "folder_id",
                "id",
                "is_favorite",
                "snippet",
                "title",
                "updated_at"
            ]
        );
        assert!(
            serde_json::to_string(&results[0])
                .expect("serialize search result to string")
                .len()
                < 1_000
        );

        let empty_results = search(&connection, "").expect("empty search over large note");
        assert_eq!(ids(&empty_results), vec!["large"]);
        assert_eq!(empty_results[0].snippet.chars().count(), 200);
    }
}
