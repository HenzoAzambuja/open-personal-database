use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use rusqlite::{Connection, OpenFlags, backup::Backup};
use serde::{Deserialize, Serialize};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;
use zip::{CompressionMethod, ZipArchive, ZipWriter, write::SimpleFileOptions};

use crate::database::AppDatabase;

const BACKUP_FORMAT_VERSION: u32 = 1;
const CURRENT_SCHEMA_VERSION: i32 = 8;
const MIN_SUPPORTED_SCHEMA_VERSION: i32 = 2;
const MAX_ARCHIVE_BYTES: u64 = 8 * 1024 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES: u64 = 8 * 1024 * 1024 * 1024;
const MAX_DATABASE_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_MANIFEST_BYTES: u64 = 1024 * 1024;
const MAX_ARCHIVE_ENTRIES: usize = 50_002;
const MAX_ATTACHMENT_COUNT: usize = 50_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct BackupManifest {
    format_version: u32,
    created_at: String,
    application_version: String,
    database_schema_version: i32,
    attachment_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupInfo {
    pub format_version: u32,
    pub created_at: String,
    pub application_version: String,
    pub database_schema_version: i32,
    pub attachment_count: usize,
    pub archive_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupOperationResult {
    pub completed_at: String,
    pub attachment_count: usize,
    pub backup_path: String,
    pub safety_backup_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedBackup {
    pub file_name: String,
    pub size_bytes: u64,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupDeletionFailure {
    pub file_name: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupDeletionResult {
    pub deleted_count: usize,
    pub failures: Vec<BackupDeletionFailure>,
}

struct WorkDirectory {
    path: PathBuf,
    preserve: bool,
}

impl WorkDirectory {
    fn create(parent: &Path) -> Result<Self, String> {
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

    fn path(&self) -> &Path {
        &self.path
    }

    fn preserve(&mut self) {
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

pub fn export(db: &AppDatabase, requested_path: &str) -> Result<BackupOperationResult, String> {
    let _operations = db.lock_operations()?;
    let destination = validate_export_path(requested_path)?;
    let data_dir = data_directory(db)?;
    let work = WorkDirectory::create(&data_dir)?;
    let database_snapshot = work.path().join("database.sqlite");
    snapshot_database(db, &database_snapshot)?;

    let temporary_path = destination
        .parent()
        .ok_or_else(|| "O destino do backup não possui uma pasta válida.".to_string())?
        .join(format!(".opd-export-{}.tmp", Uuid::new_v4()));
    let mut temporary_file = TemporaryFile::new(temporary_path.clone());
    let attachment_root = data_dir.join("attachments");
    let manifest = write_archive(&temporary_path, &database_snapshot, &attachment_root)?;
    publish_file(&temporary_path, &destination)?;
    temporary_file.disarm();

    Ok(BackupOperationResult {
        completed_at: current_timestamp()?,
        attachment_count: manifest.attachment_count,
        backup_path: destination.to_string_lossy().to_string(),
        safety_backup_path: None,
    })
}

pub fn inspect(db: &AppDatabase, requested_path: &str) -> Result<BackupInfo, String> {
    let archive_path = validate_import_path(requested_path)?;
    let data_dir = data_directory(db)?;
    let work = WorkDirectory::create(&data_dir)?;
    extract_and_validate(&archive_path, work.path())
}

pub fn restore(db: &AppDatabase, requested_path: &str) -> Result<BackupOperationResult, String> {
    let _operations = db.lock_operations()?;
    let archive_path = validate_import_path(requested_path)?;
    let data_dir = data_directory(db)?;
    let mut work = WorkDirectory::create(&data_dir)?;
    let incoming = work.path().join("incoming");
    fs::create_dir(&incoming)
        .map_err(|error| format!("Falha ao criar área temporária de restauração: {error}"))?;
    let info = extract_and_validate(&archive_path, &incoming)?;

    let database_snapshot = work.path().join("previous-database.sqlite");
    let mut live_connection = db
        .connection
        .lock()
        .map_err(|error| format!("Falha ao bloquear o banco durante restore: {error}"))?;
    snapshot_connection(&live_connection, &database_snapshot)?;

    let backup_dir = data_dir.join("backups");
    create_managed_directory(&data_dir, &backup_dir)?;
    let safety_backup_path = backup_dir.join(format!("pre-restore-{}.opd", Uuid::new_v4()));
    let safety_temporary_path = backup_dir.join(format!(".opd-pre-restore-{}.tmp", Uuid::new_v4()));
    let mut safety_temporary_file = TemporaryFile::new(safety_temporary_path.clone());
    let safety_manifest = write_archive(
        &safety_temporary_path,
        &database_snapshot,
        &data_dir.join("attachments"),
    )?;
    if safety_manifest.database_schema_version != CURRENT_SCHEMA_VERSION {
        return Err(
            "O banco atual não está em uma versão compatível para criar o backup de segurança."
                .to_string(),
        );
    }
    publish_file(&safety_temporary_path, &safety_backup_path)?;
    safety_temporary_file.disarm();

    let live_attachments = data_dir.join("attachments");
    reject_symlink_if_present(&live_attachments, "diretório de anexos")?;
    let previous_attachments = work.path().join("previous-attachments");
    let failed_attachments = work.path().join("failed-attachments");
    let had_previous_attachments = live_attachments.exists();

    if had_previous_attachments {
        fs::rename(&live_attachments, &previous_attachments).map_err(|error| {
            format!("Falha ao preparar os anexos atuais para restauração: {error}")
        })?;
    }
    if let Err(error) = fs::rename(incoming.join("attachments"), &live_attachments) {
        let rollback = restore_previous_attachments(
            &live_attachments,
            &previous_attachments,
            &failed_attachments,
            had_previous_attachments,
        );
        return match rollback {
            Ok(()) => Err(format!("Falha ao instalar os anexos do backup: {error}")),
            Err(rollback_error) => {
                work.preserve();
                Err(format!(
                    "Falha ao instalar os anexos do backup: {error}. A recuperação dos anexos também falhou: {rollback_error}. Os dados temporários foram preservados em {}.",
                    work.path().display()
                ))
            }
        };
    }

    let database_restore =
        replace_database(&incoming.join("database.sqlite"), &mut live_connection);
    if let Err(error) = database_restore {
        let database_rollback = replace_database(&database_snapshot, &mut live_connection);
        let attachment_rollback = restore_previous_attachments(
            &live_attachments,
            &previous_attachments,
            &failed_attachments,
            had_previous_attachments,
        );
        if database_rollback.is_err() || attachment_rollback.is_err() {
            work.preserve();
            return Err(format!(
                "A restauração falhou: {error}. A recuperação também encontrou falhas (banco: {}; anexos: {}). Os arquivos temporários foram preservados em {}. O backup de segurança está em {}.",
                database_rollback
                    .err()
                    .unwrap_or_else(|| "recuperado".to_string()),
                attachment_rollback
                    .err()
                    .unwrap_or_else(|| "recuperado".to_string()),
                work.path().display(),
                safety_backup_path.display()
            ));
        }
        return Err(format!(
            "A restauração falhou e os dados anteriores foram recuperados: {error}. O backup de segurança está em {}.",
            safety_backup_path.display()
        ));
    }

    Ok(BackupOperationResult {
        completed_at: current_timestamp()?,
        attachment_count: info.attachment_count,
        backup_path: archive_path.to_string_lossy().to_string(),
        safety_backup_path: Some(safety_backup_path.to_string_lossy().to_string()),
    })
}

pub fn list_managed(db: &AppDatabase) -> Result<Vec<ManagedBackup>, String> {
    let _operations = db.lock_operations()?;
    list_managed_unlocked(db)
}

pub fn delete_managed(db: &AppDatabase, file_name: &str) -> Result<(), String> {
    let _operations = db.lock_operations()?;
    delete_managed_unlocked(db, file_name)
}

pub fn delete_all_managed(db: &AppDatabase) -> Result<BackupDeletionResult, String> {
    let _operations = db.lock_operations()?;
    let backups = list_managed_unlocked(db)?;
    let mut result = BackupDeletionResult {
        deleted_count: 0,
        failures: Vec::new(),
    };
    for backup in backups {
        match delete_managed_unlocked(db, &backup.file_name) {
            Ok(()) => result.deleted_count += 1,
            Err(error) => result.failures.push(BackupDeletionFailure {
                file_name: backup.file_name,
                error,
            }),
        }
    }
    Ok(result)
}

fn list_managed_unlocked(db: &AppDatabase) -> Result<Vec<ManagedBackup>, String> {
    let backup_dir = existing_managed_backup_directory(db)?;
    let Some(backup_dir) = backup_dir else {
        return Ok(Vec::new());
    };
    let entries = fs::read_dir(&backup_dir)
        .map_err(|error| format!("Falha ao listar backups gerenciados: {error}"))?;
    let mut backups = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("Falha ao ler backup gerenciado: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("Falha ao verificar backup gerenciado: {error}"))?;
        if file_type.is_symlink()
            || !file_type.is_file()
            || !is_managed_backup_name(&entry.file_name())
        {
            continue;
        }
        let file_name = entry
            .file_name()
            .into_string()
            .map_err(|_| "A pasta de backups contém um nome de arquivo inválido.".to_string())?;
        let metadata = entry
            .metadata()
            .map_err(|error| format!("Falha ao consultar backup {file_name}: {error}"))?;
        let created_at = metadata.created().ok().and_then(format_system_time);
        backups.push(ManagedBackup {
            file_name,
            size_bytes: metadata.len(),
            created_at,
        });
    }
    backups.sort_by(|left, right| left.file_name.cmp(&right.file_name));
    Ok(backups)
}

fn delete_managed_unlocked(db: &AppDatabase, file_name: &str) -> Result<(), String> {
    let backup_dir = existing_managed_backup_directory(db)?
        .ok_or_else(|| "O diretório de backups gerenciados não existe.".to_string())?;
    validate_managed_backup_name(file_name)?;
    let path = backup_dir.join(file_name);
    let metadata = fs::symlink_metadata(&path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            format!("O backup {file_name} não existe mais.")
        } else {
            format!("Não foi possível acessar o backup {file_name}: {error}")
        }
    })?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("O item selecionado não é um arquivo regular gerenciado.".to_string());
    }
    fs::remove_file(&path)
        .map_err(|error| format!("Não foi possível excluir o backup {file_name}: {error}"))
}

fn existing_managed_backup_directory(db: &AppDatabase) -> Result<Option<PathBuf>, String> {
    let data_dir = data_directory(db)?;
    let backup_dir = data_dir.join("backups");
    let metadata = match fs::symlink_metadata(&backup_dir) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("Falha ao verificar diretório de backups: {error}")),
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("O diretório de backups não é um diretório gerenciado válido.".to_string());
    }
    let canonical_data_dir = fs::canonicalize(&data_dir)
        .map_err(|error| format!("Falha ao validar diretório de dados: {error}"))?;
    let canonical_backup_dir = fs::canonicalize(&backup_dir)
        .map_err(|error| format!("Falha ao validar diretório de backups: {error}"))?;
    if canonical_backup_dir.parent() != Some(canonical_data_dir.as_path()) {
        return Err("O diretório de backups está fora dos dados gerenciados.".to_string());
    }
    Ok(Some(canonical_backup_dir))
}

fn is_managed_backup_name(file_name: &std::ffi::OsStr) -> bool {
    Path::new(file_name)
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("opd"))
}

fn validate_managed_backup_name(file_name: &str) -> Result<(), String> {
    let path = Path::new(file_name);
    if file_name.is_empty()
        || path.components().count() != 1
        || !matches!(
            path.components().next(),
            Some(std::path::Component::Normal(_))
        )
        || !is_managed_backup_name(std::ffi::OsStr::new(file_name))
    {
        return Err("O nome do backup gerenciado é inválido.".to_string());
    }
    Ok(())
}

fn format_system_time(value: SystemTime) -> Option<String> {
    time::OffsetDateTime::from(value).format(&Rfc3339).ok()
}

fn data_directory(db: &AppDatabase) -> Result<PathBuf, String> {
    db.path
        .parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "O diretório de dados da aplicação é inválido.".to_string())
}

fn current_timestamp() -> Result<String, String> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|error| format!("Falha ao formatar a data do backup: {error}"))
}

fn validate_export_path(requested_path: &str) -> Result<PathBuf, String> {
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

fn validate_import_path(requested_path: &str) -> Result<PathBuf, String> {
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

fn reject_symlink_if_present(path: &Path, description: &str) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => {
            Err(format!("O {description} não pode ser um link simbólico."))
        }
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Falha ao verificar {description}: {error}")),
    }
}

fn create_managed_directory(parent: &Path, path: &Path) -> Result<(), String> {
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

fn snapshot_database(db: &AppDatabase, destination: &Path) -> Result<(), String> {
    let connection = db
        .connection
        .lock()
        .map_err(|error| format!("Falha ao bloquear o banco para backup: {error}"))?;
    snapshot_connection(&connection, destination)
}

fn snapshot_connection(source: &Connection, destination: &Path) -> Result<(), String> {
    let mut target = Connection::open(destination)
        .map_err(|error| format!("Falha ao criar cópia temporária do banco: {error}"))?;
    let backup = Backup::new(source, &mut target)
        .map_err(|error| format!("Falha ao iniciar cópia consistente do banco: {error}"))?;
    backup
        .run_to_completion(64, Duration::from_millis(50), None)
        .map_err(|error| format!("Falha ao copiar o banco SQLite: {error}"))?;
    drop(backup);
    target
        .execute_batch("PRAGMA journal_mode=DELETE;")
        .map_err(|error| format!("Falha ao finalizar a cópia do banco SQLite: {error}"))?;
    Ok(())
}

fn replace_database(source_path: &Path, target: &mut Connection) -> Result<(), String> {
    let source = Connection::open_with_flags(source_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|error| format!("Falha ao abrir banco validado para restore: {error}"))?;
    replace_database_connection(&source, target)?;
    crate::repositories::search_repository::rebuild(target)
        .map_err(|error| format!("Falha ao reconstruir o indice apos restore: {error}"))
}

fn replace_database_connection(source: &Connection, target: &mut Connection) -> Result<(), String> {
    let backup = Backup::new(source, target)
        .map_err(|error| format!("Falha ao iniciar restauração do banco SQLite: {error}"))?;
    backup
        .run_to_completion(64, Duration::from_millis(50), None)
        .map_err(|error| format!("Falha ao restaurar banco SQLite: {error}"))
}

fn collect_attachment_files(root: &Path) -> Result<Vec<(PathBuf, String, u64)>, String> {
    match fs::symlink_metadata(root) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => {
            return Err(format!("Falha ao verificar diretório de anexos: {error}"));
        }
        Ok(metadata) if metadata.file_type().is_symlink() => {
            return Err("O diretório de anexos não pode ser um link simbólico.".to_string());
        }
        Ok(metadata) if !metadata.is_dir() => {
            return Err("O caminho de anexos não é um diretório regular.".to_string());
        }
        Ok(_) => {}
    }
    let mut attachments = Vec::new();
    for entry in fs::read_dir(root)
        .map_err(|error| format!("Falha ao listar anexos para o backup: {error}"))?
    {
        let entry = entry.map_err(|error| format!("Falha ao ler anexo para o backup: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("Falha ao verificar anexo: {error}"))?;
        if file_type.is_symlink() || !file_type.is_file() {
            return Err(
                "O diretório de anexos contém um item que não é um arquivo regular.".to_string(),
            );
        }
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| "O diretório de anexos contém um nome de arquivo inválido.".to_string())?;
        validate_attachment_name(&name)?;
        let size = entry
            .metadata()
            .map_err(|error| format!("Falha ao consultar tamanho do anexo: {error}"))?
            .len();
        if size > MAX_ATTACHMENT_BYTES {
            return Err(format!(
                "O anexo {name} excede o limite permitido para backup."
            ));
        }
        attachments.push((entry.path(), name, size));
    }
    if attachments.len() > MAX_ATTACHMENT_COUNT {
        return Err("O número de anexos excede o limite permitido para backup.".to_string());
    }
    attachments.sort_by(|left, right| left.1.cmp(&right.1));
    Ok(attachments)
}

fn write_archive(
    archive_path: &Path,
    database_path: &Path,
    attachment_root: &Path,
) -> Result<BackupManifest, String> {
    let database_size = fs::metadata(database_path)
        .map_err(|error| format!("Falha ao consultar cópia do banco: {error}"))?
        .len();
    if database_size > MAX_DATABASE_BYTES {
        return Err("O banco excede o limite de tamanho permitido para backup.".to_string());
    }
    let attachments = collect_attachment_files(attachment_root)?;
    let total_size = attachments
        .iter()
        .try_fold(database_size, |total, attachment| {
            total.checked_add(attachment.2)
        })
        .ok_or_else(|| "O tamanho total dos dados excede o limite permitido.".to_string())?;
    if total_size > MAX_TOTAL_UNCOMPRESSED_BYTES - MAX_MANIFEST_BYTES {
        return Err("O tamanho total dos dados excede o limite permitido para backup.".to_string());
    }
    let schema_version = {
        let connection =
            Connection::open_with_flags(database_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
                .map_err(|error| format!("Falha ao consultar versão do banco: {error}"))?;
        connection
            .pragma_query_value(None, "user_version", |row| row.get::<_, i32>(0))
            .map_err(|error| format!("Falha ao consultar versão do esquema: {error}"))?
    };
    if schema_version != CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "A versão {schema_version} do banco não é compatível com o formato de backup atual."
        ));
    }
    let attachment_names: HashSet<String> = attachments
        .iter()
        .map(|(_, name, _)| name.clone())
        .collect();
    validate_database(
        database_path,
        attachment_root,
        &attachment_names,
        schema_version,
    )?;
    let manifest = BackupManifest {
        format_version: BACKUP_FORMAT_VERSION,
        created_at: current_timestamp()?,
        application_version: env!("CARGO_PKG_VERSION").to_string(),
        database_schema_version: schema_version,
        attachment_count: attachments.len(),
    };

    let archive_file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(archive_path)
        .map_err(|error| format!("Falha ao criar arquivo de backup: {error}"))?;
    let mut archive = ZipWriter::new(archive_file);
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .unix_permissions(0o600);
    archive
        .start_file("manifest.json", options)
        .map_err(|error| format!("Falha ao escrever manifesto do backup: {error}"))?;
    let manifest_json = serde_json::to_vec_pretty(&manifest)
        .map_err(|error| format!("Falha ao serializar manifesto do backup: {error}"))?;
    archive
        .write_all(&manifest_json)
        .map_err(|error| format!("Falha ao gravar manifesto do backup: {error}"))?;
    add_file_to_archive(
        &mut archive,
        database_path,
        "database.sqlite",
        database_size,
        options,
    )?;
    for (path, name, size) in &attachments {
        add_file_to_archive(
            &mut archive,
            path,
            &format!("attachments/{name}"),
            *size,
            options,
        )?;
    }
    archive
        .finish()
        .map_err(|error| format!("Falha ao concluir arquivo de backup: {error}"))?;
    let archive_size = fs::metadata(archive_path)
        .map_err(|error| format!("Falha ao consultar arquivo de backup concluído: {error}"))?
        .len();
    if archive_size > MAX_ARCHIVE_BYTES {
        return Err("O arquivo compactado excede o limite permitido para backup.".to_string());
    }
    Ok(manifest)
}

fn add_file_to_archive(
    archive: &mut ZipWriter<File>,
    source_path: &Path,
    entry_name: &str,
    expected_size: u64,
    options: SimpleFileOptions,
) -> Result<(), String> {
    archive
        .start_file(entry_name, options)
        .map_err(|error| format!("Falha ao iniciar arquivo {entry_name} no backup: {error}"))?;
    let mut source = File::open(source_path)
        .map_err(|error| format!("Falha ao ler {entry_name} para o backup: {error}"))?;
    let copied = std::io::copy(&mut source, archive)
        .map_err(|error| format!("Falha ao copiar {entry_name} para o backup: {error}"))?;
    if copied != expected_size {
        return Err(format!(
            "O tamanho de {entry_name} mudou durante a criação do backup."
        ));
    }
    Ok(())
}

fn publish_file(temporary_path: &Path, destination: &Path) -> Result<(), String> {
    let previous_path = destination
        .parent()
        .ok_or_else(|| "O destino do backup não possui uma pasta válida.".to_string())?
        .join(format!(".opd-previous-{}.tmp", Uuid::new_v4()));
    let had_destination = destination.exists();
    if had_destination {
        fs::rename(destination, &previous_path).map_err(|error| {
            format!("Não foi possível substituir o arquivo de backup existente: {error}")
        })?;
    }
    if let Err(error) = fs::rename(temporary_path, destination) {
        if had_destination {
            if let Err(rollback_error) = fs::rename(&previous_path, destination) {
                return Err(format!(
                    "Falha ao publicar o backup: {error}. Também não foi possível recuperar o arquivo anterior: {rollback_error}"
                ));
            }
        }
        return Err(format!("Falha ao publicar o arquivo de backup: {error}"));
    }
    if had_destination {
        fs::remove_file(&previous_path).map_err(|error| {
            format!("O backup foi criado, mas não foi possível remover a cópia anterior: {error}")
        })?;
    }
    Ok(())
}

struct TemporaryFile {
    path: PathBuf,
    armed: bool,
}

impl TemporaryFile {
    fn new(path: PathBuf) -> Self {
        Self { path, armed: true }
    }

    fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for TemporaryFile {
    fn drop(&mut self) {
        if self.armed {
            let _ = fs::remove_file(&self.path);
        }
    }
}

fn extract_and_validate(archive_path: &Path, destination: &Path) -> Result<BackupInfo, String> {
    let archive_size = fs::metadata(archive_path)
        .map_err(|error| format!("Falha ao consultar arquivo de backup: {error}"))?
        .len();
    if archive_size > MAX_ARCHIVE_BYTES {
        return Err("O arquivo de backup excede o limite permitido.".to_string());
    }
    let file = File::open(archive_path)
        .map_err(|error| format!("Falha ao abrir arquivo de backup: {error}"))?;
    let mut archive = ZipArchive::new(file)
        .map_err(|error| format!("O arquivo selecionado não é um ZIP válido: {error}"))?;
    if archive.len() > MAX_ARCHIVE_ENTRIES {
        return Err("O backup contém arquivos demais.".to_string());
    }
    fs::create_dir_all(destination.join("attachments"))
        .map_err(|error| format!("Falha ao preparar extração temporária: {error}"))?;

    let mut seen_entries = HashSet::new();
    let mut attachment_names = HashSet::new();
    let mut total_uncompressed = 0_u64;
    let mut manifest_seen = false;
    let mut database_seen = false;

    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("Falha ao ler entrada do backup: {error}"))?;
        let name = entry.name().to_string();
        if !seen_entries.insert(name.clone()) {
            return Err(format!("O backup contém uma entrada duplicada: {name}"));
        }
        if entry
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("O backup contém links simbólicos, que não são permitidos.".to_string());
        }
        if entry.is_dir() {
            if name != "attachments/" || entry.size() != 0 {
                return Err(format!(
                    "O backup contém um diretório não permitido: {name}"
                ));
            }
            continue;
        }

        let (target, max_size) = if name == "manifest.json" {
            manifest_seen = true;
            (destination.join("manifest.json"), MAX_MANIFEST_BYTES)
        } else if name == "database.sqlite" {
            database_seen = true;
            (destination.join("database.sqlite"), MAX_DATABASE_BYTES)
        } else if let Some(filename) = name.strip_prefix("attachments/") {
            validate_attachment_name(filename)?;
            attachment_names.insert(filename.to_string());
            if attachment_names.len() > MAX_ATTACHMENT_COUNT {
                return Err("O backup contém anexos demais.".to_string());
            }
            (
                destination.join("attachments").join(filename),
                MAX_ATTACHMENT_BYTES,
            )
        } else {
            return Err(format!("O backup contém um caminho não permitido: {name}"));
        };

        let declared_size = entry.size();
        if declared_size > max_size {
            return Err(format!(
                "A entrada {name} excede o limite de tamanho permitido."
            ));
        }
        total_uncompressed = total_uncompressed
            .checked_add(declared_size)
            .ok_or_else(|| "O tamanho descompactado do backup excede o limite.".to_string())?;
        if total_uncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES {
            return Err("O tamanho descompactado do backup excede o limite permitido.".to_string());
        }

        if name == "manifest.json" {
            let mut manifest_file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&target)
                .map_err(|error| format!("Falha ao preparar manifesto: {error}"))?;
            let mut contents = Vec::with_capacity(declared_size as usize);
            entry
                .by_ref()
                .take(declared_size.saturating_add(1))
                .read_to_end(&mut contents)
                .map_err(|error| format!("Falha ao descompactar manifesto: {error}"))?;
            if contents.len() as u64 != declared_size {
                return Err("O manifesto tem tamanho inconsistente.".to_string());
            }
            manifest_file
                .write_all(&contents)
                .map_err(|error| format!("Falha ao gravar manifesto temporário: {error}"))?;
        } else {
            let mut target_file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&target)
                .map_err(|error| format!("Falha ao preparar extração de {name}: {error}"))?;
            let copied = std::io::copy(
                &mut entry.by_ref().take(declared_size.saturating_add(1)),
                &mut target_file,
            )
            .map_err(|error| format!("Falha ao descompactar {name}: {error}"))?;
            if copied != declared_size {
                return Err(format!("A entrada {name} tem tamanho inconsistente."));
            }
        }
    }

    if !manifest_seen || !database_seen {
        return Err("O backup deve conter manifest.json e database.sqlite.".to_string());
    }
    let manifest_bytes = fs::read(destination.join("manifest.json"))
        .map_err(|error| format!("Falha ao carregar manifesto do backup: {error}"))?;
    let manifest: BackupManifest = serde_json::from_slice(&manifest_bytes)
        .map_err(|error| format!("O manifesto do backup é inválido: {error}"))?;
    if manifest.format_version != BACKUP_FORMAT_VERSION {
        return Err(format!(
            "A versão {} do formato de backup não é compatível; esta versão aceita {}.",
            manifest.format_version, BACKUP_FORMAT_VERSION
        ));
    }
    OffsetDateTime::parse(&manifest.created_at, &Rfc3339)
        .map_err(|error| format!("A data de criação no manifesto é inválida: {error}"))?;
    if manifest.application_version.trim().is_empty() || manifest.application_version.len() > 128 {
        return Err("A versão do aplicativo no manifesto é inválida.".to_string());
    }
    if manifest.attachment_count != attachment_names.len() {
        return Err("A quantidade de anexos não corresponde ao manifesto.".to_string());
    }
    if !(MIN_SUPPORTED_SCHEMA_VERSION..=CURRENT_SCHEMA_VERSION)
        .contains(&manifest.database_schema_version)
    {
        return Err(format!(
            "A versão {} do banco não é compatível com o esquema atual ({}).",
            manifest.database_schema_version, CURRENT_SCHEMA_VERSION
        ));
    }
    upgrade_backup_database(
        &destination.join("database.sqlite"),
        manifest.database_schema_version,
    )?;
    validate_database(
        &destination.join("database.sqlite"),
        destination.join("attachments").as_path(),
        &attachment_names,
        CURRENT_SCHEMA_VERSION,
    )?;

    Ok(BackupInfo {
        format_version: manifest.format_version,
        created_at: manifest.created_at,
        application_version: manifest.application_version,
        database_schema_version: CURRENT_SCHEMA_VERSION,
        attachment_count: manifest.attachment_count,
        archive_size_bytes: archive_size,
    })
}

fn upgrade_backup_database(database_path: &Path, expected_version: i32) -> Result<(), String> {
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

fn sqlite_object_names(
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

fn validate_database(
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

fn validate_attachment_name(name: &str) -> Result<(), String> {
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

fn restore_previous_attachments(
    live_attachments: &Path,
    previous_attachments: &Path,
    failed_attachments: &Path,
    had_previous_attachments: bool,
) -> Result<(), String> {
    if live_attachments.exists() {
        fs::rename(live_attachments, failed_attachments)
            .map_err(|error| format!("Falha ao mover anexos recém-instalados: {error}"))?;
    }
    if had_previous_attachments {
        fs::rename(previous_attachments, live_attachments)
            .map_err(|error| format!("Falha ao recuperar anexos anteriores: {error}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{
        fs::{self, File},
        io::Write,
        path::{Path, PathBuf},
        sync::Mutex,
    };

    use rusqlite::Connection;
    use zip::{ZipWriter, write::SimpleFileOptions};

    use super::{
        CURRENT_SCHEMA_VERSION, MIN_SUPPORTED_SCHEMA_VERSION, delete_all_managed, delete_managed,
        export, inspect, list_managed, restore, sqlite_object_names, upgrade_backup_database,
        validate_attachment_name,
    };
    use crate::database::AppDatabase;

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn create() -> Self {
            let path = std::env::temp_dir().join(format!("opd-backup-test-{}", Uuid::new_v4()));
            fs::create_dir_all(&path).expect("temporary test directory");
            Self(path)
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    use uuid::Uuid;

    fn test_database(directory: &PathBuf) -> AppDatabase {
        let database_path = directory.join("opd.sqlite3");
        let mut connection = Connection::open(&database_path).expect("test database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        let journal_mode: String = connection
            .query_row("PRAGMA journal_mode=WAL", [], |row| row.get(0))
            .expect("enable WAL");
        assert_eq!(journal_mode.to_ascii_lowercase(), "wal");
        connection
            .pragma_update(None, "synchronous", "NORMAL")
            .expect("set normal synchronous mode");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: database_path,
        }
    }

    #[test]
    fn lists_only_regular_opd_files_from_managed_backup_directory() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups")).expect("create backups directory");
        fs::write(data_dir.join("backups/safety.opd"), b"managed").expect("write backup");
        fs::write(data_dir.join("backups/work.tmp"), b"temporary").expect("write temporary");
        fs::write(directory.0.join("exported.opd"), b"external").expect("write external backup");
        let database = test_database(&data_dir);

        let backups = list_managed(&database).expect("list managed backups");

        assert_eq!(backups.len(), 1);
        assert_eq!(backups[0].file_name, "safety.opd");
        assert_eq!(backups[0].size_bytes, b"managed".len() as u64);
        if let Some(created_at) = &backups[0].created_at {
            assert!(
                time::OffsetDateTime::parse(
                    created_at,
                    &time::format_description::well_known::Rfc3339
                )
                .is_ok()
            );
        }
    }

    #[test]
    fn deletes_one_managed_backup_and_refreshes_storage_metrics() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups")).expect("create backups directory");
        fs::write(data_dir.join("backups/remove.opd"), b"remove me").expect("write backup");
        fs::write(data_dir.join("backups/keep.opd"), b"keep me").expect("write backup");
        let database = test_database(&data_dir);

        delete_managed(&database, "remove.opd").expect("delete managed backup");
        let remaining = list_managed(&database).expect("list remaining backups");
        let storage =
            crate::services::storage_service::inspect(&database).expect("inspect storage");

        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].file_name, "keep.opd");
        assert_eq!(storage.backups.count, 1);
        assert_eq!(storage.backups.size_bytes, b"keep me".len() as u64);
        assert_eq!(
            storage.total_size_bytes,
            storage.database_size_bytes + storage.backups.size_bytes
        );
    }

    #[test]
    fn delete_all_removes_each_managed_backup() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups")).expect("create backups directory");
        fs::write(data_dir.join("backups/valid.opd"), b"valid").expect("write backup");
        let database = test_database(&data_dir);

        let result = delete_all_managed(&database).expect("delete all managed backups");

        assert_eq!(result.deleted_count, 1);
        assert!(result.failures.is_empty());
        assert!(
            list_managed(&database)
                .expect("list remaining backups")
                .is_empty()
        );
    }

    #[test]
    fn rejects_non_file_backup_and_reports_deletion_failure() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups/not-a-file.opd"))
            .expect("create directory with backup extension");
        let database = test_database(&data_dir);

        let error = delete_managed(&database, "not-a-file.opd").expect_err("non-file failure");

        assert!(error.contains("não é um arquivo regular"));
        assert!(data_dir.join("backups/not-a-file.opd").is_dir());
    }

    #[test]
    fn rejects_paths_outside_backup_directory_and_protected_files() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups")).expect("create backups directory");
        let outside_path = directory.0.join("outside.opd");
        fs::write(&outside_path, b"external").expect("write external file");
        let database = test_database(&data_dir);

        assert!(delete_managed(&database, "../outside.opd").is_err());
        assert!(delete_managed(&database, r"..\outside.opd").is_err());
        assert!(delete_managed(&database, "opd.sqlite3").is_err());
        assert!(outside_path.exists());
        assert!(database.path.exists());
    }

    #[test]
    fn reports_missing_backup_without_touching_other_files() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups")).expect("create backups directory");
        let database = test_database(&data_dir);

        let error = delete_managed(&database, "missing.opd").expect_err("missing backup error");

        assert!(error.contains("não existe mais"));
        assert!(database.path.exists());
    }

    #[test]
    fn managed_backup_deletion_waits_for_restore_operation_lock() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("backups")).expect("create backups directory");
        fs::write(data_dir.join("backups/locked.opd"), b"locked").expect("write backup");
        let database = std::sync::Arc::new(test_database(&data_dir));
        let lock = database.lock_operations().expect("acquire operation lock");
        let worker_database = std::sync::Arc::clone(&database);
        let (started_tx, started_rx) = std::sync::mpsc::channel();
        let (finished_tx, finished_rx) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            started_tx.send(()).expect("signal worker start");
            let result = delete_managed(&worker_database, "locked.opd");
            finished_tx.send(result).expect("send deletion result");
        });

        started_rx.recv().expect("worker start");
        assert!(finished_rx.try_recv().is_err());
        drop(lock);
        finished_rx
            .recv_timeout(std::time::Duration::from_secs(2))
            .expect("deletion finishes after restore lock releases")
            .expect("delete backup");
        worker.join().expect("join deletion worker");
    }

    #[test]
    fn attachment_names_cannot_escape_the_archive_folder() {
        assert!(validate_attachment_name("safe-image.png").is_ok());
        assert!(validate_attachment_name("../outside.txt").is_err());
        assert!(validate_attachment_name(r"..\outside.txt").is_err());
        assert!(validate_attachment_name("C:outside.txt").is_err());
        assert!(validate_attachment_name("CON.txt").is_err());
        assert!(validate_attachment_name("LPT1").is_err());
    }

    #[test]
    fn corrupt_backup_database_is_rejected_before_migrations() {
        let directory = TestDirectory::create();
        let database_path = directory.0.join("corrupt.sqlite3");
        fs::write(&database_path, b"not a sqlite database").expect("write corrupt database");
        assert!(upgrade_backup_database(&database_path, MIN_SUPPORTED_SCHEMA_VERSION).is_err());
    }

    #[test]
    fn backup_with_incompatible_user_version_is_rejected_before_migrations() {
        let directory = TestDirectory::create();
        let database_path = directory.0.join("future.sqlite3");
        let connection = Connection::open(&database_path).expect("create database");
        connection
            .pragma_update(None, "user_version", 99)
            .expect("set future version");
        drop(connection);
        assert!(upgrade_backup_database(&database_path, MIN_SUPPORTED_SCHEMA_VERSION).is_err());
    }

    #[test]
    fn backup_with_unexpected_schema_table_is_rejected_before_migrations() {
        let directory = TestDirectory::create();
        let database_path = directory.0.join("unexpected.sqlite3");
        let connection = Connection::open(&database_path).expect("create database");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("base schema");
        connection
            .execute_batch(include_str!("../../migrations/002_query_indexes.sql"))
            .expect("indexes");
        connection
            .execute_batch("CREATE TABLE unexpected_data (value TEXT);")
            .expect("unexpected table");
        connection
            .pragma_update(None, "user_version", 2)
            .expect("set version");
        drop(connection);
        assert!(upgrade_backup_database(&database_path, 2).is_err());
        let connection = Connection::open(&database_path).expect("reopen database");
        let version = connection
            .pragma_query_value(None, "user_version", |row| row.get::<_, i32>(0))
            .expect("read version");
        assert_eq!(version, 2);
    }

    #[test]
    fn older_supported_backup_schemas_are_migrated_before_validation() {
        let directory = TestDirectory::create();
        let database_path = directory.0.join("older.sqlite3");
        let connection = Connection::open(&database_path).expect("old test database");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("initial migration");
        connection
            .execute_batch(include_str!("../../migrations/002_query_indexes.sql"))
            .expect("index migration");
        connection
            .pragma_update(None, "user_version", MIN_SUPPORTED_SCHEMA_VERSION)
            .expect("old schema version");
        drop(connection);

        super::upgrade_backup_database(&database_path, MIN_SUPPORTED_SCHEMA_VERSION)
            .expect("upgrade old backup database");
        let connection = Connection::open(&database_path).expect("open upgraded database");
        let version = connection
            .pragma_query_value(None, "user_version", |row| row.get::<_, i32>(0))
            .expect("read upgraded schema version");
        let recent_table_exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'recent_notes')",
                [],
                |row| row.get(0),
            )
            .expect("check recent notes table");
        let tasks_table_exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tasks')",
                [],
                |row| row.get(0),
            )
            .expect("check tasks table");
        assert_eq!(version, CURRENT_SCHEMA_VERSION);
        assert!(recent_table_exists);
        assert!(tasks_table_exists);
    }

    #[test]
    fn schema_v6_backup_is_validated_then_migrated_to_current_schema() {
        let directory = TestDirectory::create();
        let database_path = directory.0.join("schema-v6.sqlite3");
        let connection = Connection::open(&database_path).expect("create schema v6 database");
        for migration in [
            include_str!("../../migrations/001_initial.sql"),
            include_str!("../../migrations/002_query_indexes.sql"),
            include_str!("../../migrations/003_recent_notes.sql"),
            include_str!("../../migrations/004_tasks.sql"),
            include_str!("../../migrations/005_search_fts.sql"),
            include_str!("../../migrations/006_note_links.sql"),
        ] {
            connection
                .execute_batch(migration)
                .expect("apply legacy migration");
        }
        connection
            .pragma_update(None, "user_version", 6)
            .expect("set schema version");
        drop(connection);

        upgrade_backup_database(&database_path, 6).expect("upgrade schema v6 backup");
        let connection = Connection::open(&database_path).expect("open upgraded backup");
        let version = connection
            .pragma_query_value(None, "user_version", |row| row.get::<_, i32>(0))
            .expect("read current schema version");
        assert_eq!(version, CURRENT_SCHEMA_VERSION);
        assert!(
            sqlite_object_names(&connection, "table")
                .expect("read tables")
                .contains("search_entity_rows")
        );
    }

    #[test]
    fn migration_failure_in_restore_keeps_live_database_and_attachments_unchanged() {
        let directory = TestDirectory::create();
        let live_dir = directory.0.join("live-data");
        fs::create_dir_all(live_dir.join("attachments")).expect("create live attachments");
        let live_database = test_database(&live_dir);
        {
            let connection = live_database.connection.lock().expect("lock live database");
            connection.execute(
                "INSERT INTO notes(id, title, content) VALUES ('live-note', 'Preserved', 'live')",
                [],
            ).expect("insert live note");
        }
        let sentinel_path = live_dir.join("attachments/sentinel.txt");
        fs::write(&sentinel_path, b"preserved attachment directory").expect("write sentinel");

        let incoming_database_path = directory.0.join("incoming-v2.sqlite3");
        let incoming = Connection::open(&incoming_database_path).expect("create incoming database");
        incoming
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("apply schema 1");
        incoming
            .execute_batch(include_str!("../../migrations/002_query_indexes.sql"))
            .expect("apply schema 2");
        incoming
            .execute_batch(
                "CREATE TRIGGER search_notes_insert AFTER INSERT ON notes BEGIN SELECT 1; END;",
            )
            .expect("create migration conflict");
        incoming
            .pragma_update(None, "user_version", 2)
            .expect("set schema v2");
        drop(incoming);

        let backup_path = directory.0.join("migration-failure.opd");
        let manifest = serde_json::json!({
            "format_version": 1,
            "created_at": "2026-12-01T12:00:00Z",
            "application_version": "0.1.0",
            "database_schema_version": 2,
            "attachment_count": 0
        })
        .to_string();
        let mut archive = ZipWriter::new(File::create(&backup_path).expect("create archive"));
        archive
            .start_file("manifest.json", SimpleFileOptions::default())
            .expect("write manifest entry");
        archive
            .write_all(manifest.as_bytes())
            .expect("write manifest");
        archive
            .start_file("database.sqlite", SimpleFileOptions::default())
            .expect("write database entry");
        archive
            .write_all(&fs::read(&incoming_database_path).expect("read incoming database"))
            .expect("write incoming database");
        archive.finish().expect("finish archive");

        assert!(restore(&live_database, backup_path.to_str().expect("backup path")).is_err());
        let connection = live_database
            .connection
            .lock()
            .expect("lock live database after failure");
        let title: String = connection
            .query_row(
                "SELECT title FROM notes WHERE id = 'live-note'",
                [],
                |row| row.get(0),
            )
            .expect("read preserved note");
        assert_eq!(title, "Preserved");
        assert_eq!(
            fs::read(sentinel_path).expect("read preserved attachment sentinel"),
            b"preserved attachment directory"
        );
    }

    #[test]
    fn backup_inspection_and_restore_round_trip_database_and_attachments() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(data_dir.join("attachments")).expect("attachment directory");
        let database = test_database(&data_dir);
        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute(
                    "INSERT INTO notes (id, title, content) VALUES ('note-1', 'Original', 'Body')",
                    [],
                )
                .expect("insert note");
            connection
                .execute(
                    "INSERT INTO attachments (id, note_id, filename, file_path, size_bytes)
                     VALUES ('attachment-1', 'note-1', 'file.txt', 'attachments/file-1.txt', 8)",
                    [],
                )
                .expect("insert attachment");
        }
        fs::write(data_dir.join("attachments/file-1.txt"), b"original").expect("attachment file");
        let backup_path = directory.0.join("export.opd");

        let result =
            export(&database, backup_path.to_str().expect("backup path")).expect("export backup");
        assert_eq!(result.attachment_count, 1);
        let preview =
            inspect(&database, backup_path.to_str().expect("backup path")).expect("inspect backup");
        assert_eq!(preview.attachment_count, 1);
        assert_eq!(preview.database_schema_version, CURRENT_SCHEMA_VERSION);

        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute("UPDATE notes SET title = 'Changed' WHERE id = 'note-1'", [])
                .expect("change note");
        }
        fs::write(data_dir.join("attachments/file-1.txt"), b"changed").expect("change attachment");
        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute(
                    "UPDATE attachments SET size_bytes = 7 WHERE id = 'attachment-1'",
                    [],
                )
                .expect("update attachment size");
        }
        let restored =
            restore(&database, backup_path.to_str().expect("backup path")).expect("restore backup");
        let safety_path = restored.safety_backup_path.expect("safety backup path");
        assert!(Path::new(&safety_path).is_file());
        let safety_preview = inspect(&database, &safety_path).expect("inspect safety backup");
        assert_eq!(safety_preview.attachment_count, 1);
        let connection = database.connection.lock().expect("database lock");
        let title: String = connection
            .query_row("SELECT title FROM notes WHERE id = 'note-1'", [], |row| {
                row.get(0)
            })
            .expect("restored note");
        assert_eq!(title, "Original");
        let indexed_note_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM search_index WHERE search_index MATCH '\"Original\"' AND entity_type = 'note'",
                [],
                |row| row.get(0),
            )
            .expect("restored note is indexed");
        assert_eq!(indexed_note_count, 1);
        assert_eq!(
            fs::read(data_dir.join("attachments/file-1.txt")).expect("restored attachment"),
            b"original"
        );
    }

    #[test]
    fn backup_round_trip_preserves_projects_and_tasks() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(&data_dir).expect("data directory");
        let database = test_database(&data_dir);
        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute(
                    "INSERT INTO projects (id, name, status) VALUES ('proj-1', 'Projeto Backup', 'active')",
                    [],
                )
                .expect("insert project");
            connection
                .execute(
                    "INSERT INTO tasks (id, project_id, title, status, priority, due_date, completed_at)
                     VALUES ('task-1', 'proj-1', 'Tarefa 1', 'done', 'high', '2026-12-20', CURRENT_TIMESTAMP)",
                    [],
                )
                .expect("insert task");
        }
        let backup_path = directory.0.join("tasks-backup.opd");
        export(&database, backup_path.to_str().expect("backup path")).expect("export backup");

        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute("DELETE FROM projects WHERE id = 'proj-1'", [])
                .expect("delete project");
        }

        restore(&database, backup_path.to_str().expect("backup path")).expect("restore backup");
        let connection = database.connection.lock().expect("database lock");
        let (title, project_id, status): (String, String, String) = connection
            .query_row(
                "SELECT title, project_id, status FROM tasks WHERE id = 'task-1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .expect("restored task");
        assert_eq!(title, "Tarefa 1");
        assert_eq!(project_id, "proj-1");
        assert_eq!(status, "done");
    }

    #[test]
    fn backup_round_trip_preserves_custom_templates() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(&data_dir).expect("data directory");
        let database = test_database(&data_dir);
        {
            let connection = database.connection.lock().expect("database lock");
            connection.execute(
                "INSERT INTO note_templates (id, name, description, category, icon, content, is_builtin)
                 VALUES ('custom-template', 'Custom', 'Description', 'Work', 'FileText', '# Body', 0)",
                [],
            ).expect("insert custom template");
        }
        let backup_path = directory.0.join("templates.opd");
        export(&database, backup_path.to_str().expect("backup path")).expect("export backup");
        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute(
                    "DELETE FROM note_templates WHERE id = 'custom-template'",
                    [],
                )
                .expect("delete custom template");
        }
        restore(&database, backup_path.to_str().expect("backup path")).expect("restore backup");
        let connection = database.connection.lock().expect("database lock");
        let content: String = connection
            .query_row(
                "SELECT content FROM note_templates WHERE id = 'custom-template'",
                [],
                |row| row.get(0),
            )
            .expect("custom template restored");
        assert_eq!(content, "# Body");
    }

    #[test]
    fn schema_v7_backup_migrates_with_native_templates() {
        let directory = TestDirectory::create();
        let database_path = directory.0.join("schema-v7.sqlite3");
        let connection = Connection::open(&database_path).expect("create schema v7 database");
        for migration in [
            include_str!("../../migrations/001_initial.sql"),
            include_str!("../../migrations/002_query_indexes.sql"),
            include_str!("../../migrations/003_recent_notes.sql"),
            include_str!("../../migrations/004_tasks.sql"),
            include_str!("../../migrations/005_search_fts.sql"),
            include_str!("../../migrations/006_note_links.sql"),
            include_str!("../../migrations/007_search_row_mapping.sql"),
        ] {
            connection
                .execute_batch(migration)
                .expect("apply legacy migration");
        }
        connection
            .pragma_update(None, "user_version", 7)
            .expect("set schema version");
        connection.execute("INSERT INTO notes (id, title, content) VALUES ('legacy-note', 'Legacy', 'Preserved')", [])
            .expect("insert legacy note");
        drop(connection);

        upgrade_backup_database(&database_path, 7).expect("upgrade schema v7 backup");
        let connection = Connection::open(&database_path).expect("open upgraded backup");
        let template_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM note_templates WHERE is_builtin = 1",
                [],
                |row| row.get(0),
            )
            .expect("native templates seeded");
        let note_content: String = connection
            .query_row(
                "SELECT content FROM notes WHERE id = 'legacy-note'",
                [],
                |row| row.get(0),
            )
            .expect("legacy note preserved");
        assert_eq!(template_count, 6);
        assert_eq!(note_content, "Preserved");
    }

    #[test]
    fn backup_from_schema_v3_without_tasks_is_migrated_and_restored() {
        let directory = TestDirectory::create();
        let source_dir = directory.0.join("v3");
        fs::create_dir_all(&source_dir).expect("v3 directory");
        let v3_db_path = source_dir.join("database.sqlite");
        {
            let connection = Connection::open(&v3_db_path).expect("v3 database");
            connection
                .execute_batch(include_str!("../../migrations/001_initial.sql"))
                .expect("001");
            connection
                .execute_batch(include_str!("../../migrations/002_query_indexes.sql"))
                .expect("002");
            connection
                .execute_batch(include_str!("../../migrations/003_recent_notes.sql"))
                .expect("003");
            connection
                .execute(
                    "INSERT INTO projects (id, name, status) VALUES ('legacy-proj', 'Legado', 'active')",
                    [],
                )
                .expect("insert legacy project");
            connection
                .pragma_update(None, "user_version", 3)
                .expect("set v3");
        }

        let archive_path = directory.0.join("legacy-v3.opd");
        let manifest_json = serde_json::json!({
            "format_version": 1,
            "created_at": "2026-12-01T12:00:00Z",
            "application_version": "0.1.0",
            "database_schema_version": 3,
            "attachment_count": 0
        })
        .to_string();
        let mut archive = ZipWriter::new(File::create(&archive_path).expect("archive file"));
        let options = SimpleFileOptions::default();
        archive
            .start_file("manifest.json", options)
            .expect("manifest entry");
        archive
            .write_all(manifest_json.as_bytes())
            .expect("manifest bytes");
        archive
            .start_file("database.sqlite", options)
            .expect("db entry");
        archive
            .write_all(&fs::read(&v3_db_path).expect("read v3 db"))
            .expect("db bytes");
        archive.finish().expect("finish legacy archive");

        let live_dir = directory.0.join("live");
        fs::create_dir_all(&live_dir).expect("live dir");
        let live_db = test_database(&live_dir);
        let preview = inspect(&live_db, archive_path.to_str().expect("archive path"))
            .expect("inspect legacy backup");
        assert_eq!(preview.database_schema_version, CURRENT_SCHEMA_VERSION);

        restore(&live_db, archive_path.to_str().expect("archive path"))
            .expect("restore legacy backup");
        let connection = live_db.connection.lock().expect("live lock");
        let project_name: String = connection
            .query_row(
                "SELECT name FROM projects WHERE id = 'legacy-proj'",
                [],
                |row| row.get(0),
            )
            .expect("legacy project restored");
        let task_count: i64 = connection
            .query_row("SELECT COUNT(*) FROM tasks", [], |row| row.get(0))
            .expect("tasks table exists after restore");
        assert_eq!(project_name, "Legado");
        assert_eq!(task_count, 0);
    }

    #[test]
    fn archive_paths_cannot_write_outside_the_extraction_directory() {
        let directory = TestDirectory::create();
        let data_dir = directory.0.join("data");
        fs::create_dir_all(&data_dir).expect("data directory");
        let database = test_database(&data_dir);
        let archive_path = directory.0.join("unsafe.opd");
        let mut archive = ZipWriter::new(File::create(&archive_path).expect("archive"));
        archive
            .start_file("attachments/../outside.txt", SimpleFileOptions::default())
            .expect("archive entry");
        archive.write_all(b"unsafe").expect("archive data");
        archive.finish().expect("finish archive");

        assert!(inspect(&database, archive_path.to_str().expect("archive path")).is_err());
        assert!(!directory.0.join("outside.txt").exists());
    }
}
