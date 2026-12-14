use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
};

use rusqlite::{Connection, OpenFlags};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::database::AppDatabase;

use super::constants::{CURRENT_SCHEMA_VERSION, MAX_ARCHIVE_BYTES};

pub(crate) struct WorkDirectory {
    path: PathBuf,
    preserve: bool,
}

impl WorkDirectory {
    pub(crate) fn create(parent: &Path) -> Result<Self, String> {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Falha ao preparar diretório temporário: {error}"))?;
        let path = parent.join(format!(".opd-work-{}", Uuid::new_v4()));
        fs::create_dir(&path)
            .map_err(|error| format!("Falha ao criar diretório temporário: {error}"))?;
        Ok(Self {
            path,
            preserve: false,
        })
    }

    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    pub(crate) fn preserve(&mut self) {
        self.preserve = true;
    }
}

impl Drop for WorkDirectory {
    fn drop(&mut self) {
        if !self.preserve {
            let _ = fs::remove_dir_all(&self.path);
        }
    }
}

pub(crate) fn data_directory(db: &AppDatabase) -> Result<PathBuf, String> {
    db.path
        .parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "O diretório de dados da aplicação é inválido.".to_string())
}

pub(crate) fn current_timestamp() -> Result<String, String> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|error| format!("Falha ao formatar a data do backup: {error}"))
}

pub(crate) fn validate_export_path(requested_path: &str) -> Result<PathBuf, String> {
    let requested = Path::new(requested_path);
    let file_name = requested
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty() && *name != "." && *name != "..")
        .ok_or_else(|| "O caminho de exportação é inválido.".to_string())?;
    if !requested
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("opd"))
    {
        return Err("O arquivo de backup deve usar a extensão .opd.".to_string());
    }
    let parent = requested
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let canonical_parent = fs::canonicalize(parent).map_err(|error| {
        format!("A pasta escolhida para o backup não existe ou não pode ser acessada: {error}")
    })?;
    let destination = canonical_parent.join(file_name);
    reject_symlink_if_present(&destination, "arquivo de destino")?;
    if destination.exists() && !destination.is_file() {
        return Err("O caminho escolhido já existe e não é um arquivo.".to_string());
    }
    Ok(destination)
}

pub(crate) fn validate_import_path(requested_path: &str) -> Result<PathBuf, String> {
    let path = Path::new(requested_path);
    if !path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("opd"))
    {
        return Err("Selecione um arquivo com extensão .opd.".to_string());
    }
    let metadata = fs::metadata(path)
        .map_err(|error| format!("Não foi possível acessar o arquivo de backup: {error}"))?;
    if !metadata.is_file() {
        return Err("O arquivo selecionado não é um arquivo regular.".to_string());
    }
    if metadata.len() > MAX_ARCHIVE_BYTES {
        return Err("O arquivo de backup excede o limite de tamanho permitido.".to_string());
    }
    fs::canonicalize(path)
        .map_err(|error| format!("Não foi possível validar o caminho do backup: {error}"))
}

pub(crate) fn reject_symlink_if_present(path: &Path, description: &str) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => {
            Err(format!("O {description} não pode ser um link simbólico."))
        }
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Falha ao verificar {description}: {error}")),
    }
}

pub(crate) fn create_managed_directory(parent: &Path, path: &Path) -> Result<(), String> {
    fs::create_dir_all(path)
        .map_err(|error| format!("Falha ao preparar diretório de backups: {error}"))?;
    let canonical_parent = fs::canonicalize(parent)
        .map_err(|error| format!("Falha ao validar diretório de dados: {error}"))?;
    let canonical_path = fs::canonicalize(path)
        .map_err(|error| format!("Falha ao validar diretório de backups: {error}"))?;
    if !canonical_path.starts_with(canonical_parent) {
        return Err(
            "O diretório de backups está fora dos dados gerenciados pela aplicação.".to_string(),
        );
    }
    if fs::symlink_metadata(path)
        .map_err(|error| format!("Falha ao verificar diretório de backups: {error}"))?
        .file_type()
        .is_symlink()
    {
        return Err("O diretório de backups não pode ser um link simbólico.".to_string());
    }
    Ok(())
}

pub(crate) fn validate_database(
    database_path: &Path,
    attachment_root: &Path,
    archive_attachments: &HashSet<String>,
    manifest_schema_version: i32,
) -> Result<(), String> {
    let connection =
        Connection::open_with_flags(database_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|error| format!("O banco dentro do backup não pode ser aberto: {error}"))?;
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| format!("Falha ao verificar integridade do banco: {error}"))?;
    if integrity != "ok" {
        return Err(format!(
            "O banco do backup falhou na verificação de integridade: {integrity}"
        ));
    }
    let schema_version: i32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| format!("Falha ao verificar versão do banco: {error}"))?;
    if schema_version != manifest_schema_version || schema_version != CURRENT_SCHEMA_VERSION {
        return Err("A versão real do esquema do banco não corresponde ao manifesto.".to_string());
    }
    validate_schema_objects(&connection)?;

    let (search_rows, mapped_rows, has_unmapped_row): (i64, i64, bool) = connection
        .query_row(
            "SELECT
                (SELECT COUNT(*) FROM search_index),
                (SELECT COUNT(*) FROM search_entity_rows),
                EXISTS(
                    SELECT 1 FROM search_index s
                    LEFT JOIN search_entity_rows r
                      ON r.search_rowid = s.rowid
                     AND r.entity_type = s.entity_type
                     AND r.entity_id = s.entity_id
                    WHERE r.search_rowid IS NULL
                )",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|error| format!("Falha ao verificar mapeamento do indice de busca: {error}"))?;
    if search_rows != mapped_rows || has_unmapped_row {
        return Err(
            "O indice FTS5 e seu mapeamento de entidades estao inconsistentes.".to_string(),
        );
    }

    let mut foreign_keys = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(|error| format!("Falha ao verificar referências do banco: {error}"))?;
    if foreign_keys
        .query([])
        .map_err(|error| format!("Falha ao verificar referências do banco: {error}"))?
        .next()
        .map_err(|error| format!("Falha ao ler referências do banco: {error}"))?
        .is_some()
    {
        return Err("O banco do backup contém referências inconsistentes.".to_string());
    }

    let mut statement = connection
        .prepare("SELECT file_path, size_bytes FROM attachments")
        .map_err(|error| {
            format!("O banco do backup não contém a tabela de anexos esperada: {error}")
        })?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<i64>>(1)?))
        })
        .map_err(|error| format!("Falha ao consultar anexos do banco: {error}"))?;
    for row in rows {
        let (stored_path, recorded_size) =
            row.map_err(|error| format!("Falha ao ler registro de anexo: {error}"))?;
        let filename = stored_path.strip_prefix("attachments/").ok_or_else(|| {
            "O banco contém um caminho de anexo fora do diretório gerenciado.".to_string()
        })?;
        validate_attachment_name(filename)?;
        if !archive_attachments.contains(filename) {
            return Err(format!(
                "O arquivo anexado {filename} está ausente no backup."
            ));
        }
        let metadata = fs::metadata(attachment_root.join(filename))
            .map_err(|error| format!("Falha ao validar arquivo anexado {filename}: {error}"))?;
        if let Some(recorded_size) = recorded_size {
            if recorded_size < 0 || metadata.len() != recorded_size as u64 {
                return Err(format!(
                    "O tamanho do anexo {filename} não corresponde ao banco."
                ));
            }
        }
    }
    Ok(())
}

fn validate_schema_objects(connection: &Connection) -> Result<(), String> {
    let expected_tables: HashSet<&str> = [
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
        "note_templates",
    ]
    .into_iter()
    .collect();
    let expected_indexes: HashSet<&str> = [
        "idx_notes_folder",
        "idx_notes_updated",
        "idx_attachments_note",
        "idx_folders_parent",
        "idx_project_notes_note",
        "idx_note_tags_tag",
        "idx_attachments_note_created",
        "idx_recent_notes_order",
        "idx_tasks_project",
        "idx_tasks_status_due",
        "idx_tasks_updated",
        "idx_note_links_target_source",
        "idx_note_templates_builtin_name",
    ]
    .into_iter()
    .collect();
    let expected_triggers: HashSet<&str> = [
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
    ]
    .into_iter()
    .collect();
    let mut tables = HashSet::new();
    let mut indexes = HashSet::new();
    let mut triggers = HashSet::new();
    let mut statement = connection
        .prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")
        .map_err(|error| format!("Falha ao verificar estrutura do banco: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Falha ao listar estrutura do banco: {error}"))?;
    for row in rows {
        let (kind, name) =
            row.map_err(|error| format!("Falha ao ler estrutura do banco: {error}"))?;
        match kind.as_str() {
            "table" if expected_tables.contains(name.as_str()) => {
                tables.insert(name);
            }
            "index" if expected_indexes.contains(name.as_str()) => {
                indexes.insert(name);
            }
            "trigger" if expected_triggers.contains(name.as_str()) => {
                triggers.insert(name);
            }
            _ => {
                return Err(format!(
                    "O banco contém estrutura não permitida: {kind} {name}"
                ));
            }
        }
    }
    if tables.len() != expected_tables.len()
        || indexes.len() != expected_indexes.len()
        || triggers.len() != expected_triggers.len()
    {
        return Err("O banco não possui todos os objetos de schema esperados.".to_string());
    }
    Ok(())
}

pub(crate) fn validate_attachment_name(name: &str) -> Result<(), String> {
    let device_name = name
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let reserved_windows_name = matches!(device_name.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (["COM", "LPT"].iter().any(|prefix| {
            device_name.strip_prefix(prefix).is_some_and(|number| {
                matches!(number, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9")
            })
        }));
    if name.is_empty()
        || name.len() > 255
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
        || name.contains(':')
        || name.chars().any(char::is_control)
        || name.trim_matches([' ', '.']) != name
        || reserved_windows_name
    {
        return Err(format!("O nome de anexo {name:?} não é permitido."));
    }
    Ok(())
}
