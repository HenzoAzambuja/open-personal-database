use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

use rusqlite::{Connection, OpenFlags};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;
use zip::{CompressionMethod, ZipArchive, ZipWriter, write::SimpleFileOptions};

use super::{
    constants::{
        BACKUP_FORMAT_VERSION, CURRENT_SCHEMA_VERSION, MAX_ARCHIVE_BYTES, MAX_ARCHIVE_ENTRIES,
        MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COUNT, MAX_DATABASE_BYTES, MAX_MANIFEST_BYTES,
        MAX_TOTAL_UNCOMPRESSED_BYTES, MIN_SUPPORTED_SCHEMA_VERSION,
    },
    models::{BackupInfo, BackupManifest},
    schema_upgrade::upgrade_backup_database,
    validation::{current_timestamp, validate_attachment_name, validate_database},
};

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

pub(crate) fn write_archive(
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

pub(crate) fn publish_file(temporary_path: &Path, destination: &Path) -> Result<(), String> {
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

pub(crate) struct TemporaryFile {
    path: PathBuf,
    armed: bool,
}

impl TemporaryFile {
    pub(crate) fn new(path: PathBuf) -> Self {
        Self { path, armed: true }
    }

    pub(crate) fn disarm(&mut self) {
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

pub(crate) fn extract_and_validate(
    archive_path: &Path,
    destination: &Path,
) -> Result<BackupInfo, String> {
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
