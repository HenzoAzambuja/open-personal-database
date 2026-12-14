use std::{collections::HashSet, path::Path};

use rusqlite::{Connection, OpenFlags};

use crate::database::AppDatabase;

use super::constants::{CURRENT_SCHEMA_VERSION, MIN_SUPPORTED_SCHEMA_VERSION};

pub(crate) fn upgrade_backup_database(
    database_path: &Path,
    expected_version: i32,
) -> Result<(), String> {
    let mut connection = Connection::open_with_flags(
        database_path,
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|error| format!("Falha ao preparar migração do banco do backup: {error}"))?;
    connection
        .pragma_update(None, "foreign_keys", "ON")
        .map_err(|error| {
            format!("Falha ao habilitar integridade referencial no backup: {error}")
        })?;
    let actual_version = connection
        .pragma_query_value(None, "user_version", |row| row.get::<_, i32>(0))
        .map_err(|error| format!("Falha ao consultar versão do banco do backup: {error}"))?;
    if actual_version != expected_version {
        return Err("A versão real do banco não corresponde ao manifesto do backup.".to_string());
    }
    if !(MIN_SUPPORTED_SCHEMA_VERSION..=CURRENT_SCHEMA_VERSION).contains(&actual_version) {
        return Err(format!(
            "A versão {actual_version} do banco não é compatível com o esquema atual ({CURRENT_SCHEMA_VERSION})."
        ));
    }

    validate_database_before_migration(&connection, actual_version)?;

    if actual_version < CURRENT_SCHEMA_VERSION {
        AppDatabase::run_migrations(&mut connection)
            .map_err(|error| format!("Falha ao migrar banco do backup: {error}"))?;
    }
    Ok(())
}

fn validate_database_before_migration(
    connection: &Connection,
    schema_version: i32,
) -> Result<(), String> {
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| format!("Falha ao verificar banco antes da migration: {error}"))?;
    if integrity != "ok" {
        return Err(format!("O banco do backup estÃ¡ corrompido: {integrity}"));
    }

    let required_tables: &[&str] = match schema_version {
        2 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
        ],
        3 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
            "recent_notes",
        ],
        4 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
            "recent_notes",
            "tasks",
        ],
        5 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
            "recent_notes",
            "tasks",
            "search_index",
            "search_index_content",
            "search_index_data",
            "search_index_idx",
            "search_index_docsize",
            "search_index_config",
        ],
        6 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
            "recent_notes",
            "tasks",
            "note_links",
            "search_index",
            "search_index_content",
            "search_index_data",
            "search_index_idx",
            "search_index_docsize",
            "search_index_config",
        ],
        7 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
            "recent_notes",
            "tasks",
            "note_links",
            "search_index",
            "search_index_content",
            "search_index_data",
            "search_index_idx",
            "search_index_docsize",
            "search_index_config",
            "search_entity_rows",
        ],
        8 => &[
            "folders",
            "notes",
            "projects",
            "project_notes",
            "tags",
            "note_tags",
            "attachments",
            "recent_notes",
            "tasks",
            "search_index",
            "search_index_content",
            "search_index_data",
            "search_index_idx",
            "search_index_docsize",
            "search_index_config",
            "note_links",
            "search_entity_rows",
            "note_templates",
        ],
        _ => return Err("A versÃ£o do esquema do backup nÃ£o Ã© suportada.".to_string()),
    };
    let actual_tables = sqlite_object_names(connection, "table")?;
    for table in required_tables {
        if !actual_tables.contains(*table) {
            return Err(format!(
                "O banco do backup nÃ£o contÃ©m a tabela esperada: {table}."
            ));
        }
    }
    if actual_tables
        .iter()
        .any(|table| !required_tables.contains(&table.as_str()))
    {
        return Err(
            "O banco do backup contÃ©m tabelas inesperadas para a versÃ£o declarada.".to_string(),
        );
    }

    if schema_version >= 5 {
        let required_triggers = [
            "search_notes_insert",
            "search_notes_update",
            "search_notes_delete",
            "search_folders_insert",
            "search_folders_update",
            "search_folders_delete",
            "search_projects_insert",
            "search_projects_update",
            "search_projects_delete",
            "search_tasks_insert",
            "search_tasks_update",
            "search_tasks_delete",
            "search_tags_insert",
            "search_tags_update",
            "search_tags_delete",
        ];
        let actual_triggers = sqlite_object_names(connection, "trigger")?;
        for trigger in required_triggers {
            if !actual_triggers.contains(trigger) {
                return Err(format!(
                    "O banco do backup nÃ£o contÃ©m o trigger esperado: {trigger}."
                ));
            }
        }
        if actual_triggers.len() != required_triggers.len() {
            return Err(
                "O banco do backup contÃ©m triggers inesperados para a versÃ£o declarada."
                    .to_string(),
            );
        }
    }

    let mut foreign_keys = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(|error| format!("Falha ao preparar verificaÃ§Ã£o referencial: {error}"))?;
    if foreign_keys
        .query([])
        .map_err(|error| format!("Falha ao verificar referÃªncias do banco: {error}"))?
        .next()
        .map_err(|error| format!("Falha ao ler referÃªncias do banco: {error}"))?
        .is_some()
    {
        return Err(
            "O banco do backup contÃ©m referÃªncias inconsistentes antes da migration.".to_string(),
        );
    }
    Ok(())
}

pub(crate) fn sqlite_object_names(
    connection: &Connection,
    object_type: &str,
) -> Result<HashSet<String>, String> {
    let query = match object_type {
        "table" => {
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        }
        "trigger" => {
            "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name NOT LIKE 'sqlite_%'"
        }
        _ => return Err("Tipo de objeto SQLite invÃ¡lido.".to_string()),
    };
    let mut statement = connection
        .prepare(query)
        .map_err(|error| format!("Falha ao inspecionar estrutura do banco: {error}"))?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| format!("Falha ao consultar estrutura do banco: {error}"))?;
    rows.collect::<rusqlite::Result<HashSet<_>>>()
        .map_err(|error| format!("Falha ao ler estrutura do banco: {error}"))
}
