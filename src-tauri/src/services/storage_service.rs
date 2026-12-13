use std::{
    collections::HashSet,
    fs,
    io::ErrorKind,
    path::{Component, Path, PathBuf},
};

use crate::{
    database::AppDatabase,
    models::storage::{StorageBackupSummary, StorageInfo},
    repositories::storage_repository,
};

pub fn inspect(db: &AppDatabase) -> Result<StorageInfo, String> {
    let data_dir = db
        .path
        .parent()
        .ok_or_else(|| "O diretório de dados da aplicação é inválido.".to_string())?;
    let attachment_dir = data_dir.join("attachments");
    let backup_dir = data_dir.join("backups");
    let mut warnings = Vec::new();

    let database_size_bytes = database_size(&db.path, &mut warnings)?;
    let attachment_paths = {
        let connection = db
            .connection
            .lock()
            .map_err(|error| format!("Falha ao consultar registros de anexos: {error}"))?;
        storage_repository::attachment_paths(&connection)
            .map_err(|error| format!("Falha ao consultar registros de anexos: {error}"))?
    };
    let (attachment_count, attachment_size_bytes, disk_files) =
        scan_managed_files(&attachment_dir, "anexos", &mut warnings)?;
    let backup_summary = scan_backups(&backup_dir, &mut warnings)?;

    let recorded_files: HashSet<String> = attachment_paths
        .iter()
        .filter_map(|stored_path| managed_attachment_filename(stored_path))
        .collect();
    let missing_count = recorded_files.difference(&disk_files).count();
    let orphan_count = disk_files.difference(&recorded_files).count();
    if missing_count > 0 {
        warnings.push(format!(
            "{missing_count} registro(s) de anexo apontam para arquivos ausentes."
        ));
    }
    if orphan_count > 0 {
        warnings.push(format!(
            "{orphan_count} arquivo(s) no diretório de anexos não possuem registro no banco."
        ));
    }
    if recorded_files.len() != attachment_paths.len() {
        warnings.push("Há registros de anexos com caminhos inválidos no banco.".to_string());
    }

    let total_size_bytes = database_size_bytes
        .saturating_add(attachment_size_bytes)
        .saturating_add(backup_summary.size_bytes);

    Ok(StorageInfo {
        data_directory: data_dir.to_string_lossy().into_owned(),
        database_path: db.path.to_string_lossy().into_owned(),
        attachment_directory: attachment_dir.to_string_lossy().into_owned(),
        database_size_bytes,
        attachment_size_bytes,
        attachment_count,
        attachment_record_count: attachment_paths.len(),
        total_size_bytes,
        backups: StorageBackupSummary {
            directory_path: backup_summary.directory_path,
            count: backup_summary.count,
            size_bytes: backup_summary.size_bytes,
        },
        warnings,
    })
}

fn database_size(path: &Path, warnings: &mut Vec<String>) -> Result<u64, String> {
    let mut size = regular_file_size(path, "banco de dados", false)?;
    for suffix in ["-wal", "-shm"] {
        let sidecar = PathBuf::from(format!("{}{suffix}", path.display()));
        match regular_file_size(&sidecar, "arquivo auxiliar do banco", true) {
            Ok(sidecar_size) => size = size.saturating_add(sidecar_size),
            Err(error) => warnings.push(error),
        }
    }
    Ok(size)
}

fn regular_file_size(path: &Path, label: &str, optional: bool) -> Result<u64, String> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if optional && error.kind() == ErrorKind::NotFound => return Ok(0),
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Err(format!("O arquivo do {label} não foi encontrado."));
        }
        Err(error) => return Err(format!("Falha ao acessar {label}: {error}")),
    };
    if metadata.file_type().is_symlink() {
        return Err(format!("O {label} não pode ser um link simbólico."));
    }
    if !metadata.is_file() {
        return Err(format!("O caminho do {label} não é um arquivo regular."));
    }
    Ok(metadata.len())
}

fn scan_managed_files(
    directory: &Path,
    label: &str,
    warnings: &mut Vec<String>,
) -> Result<(usize, u64, HashSet<String>), String> {
    let metadata = match fs::symlink_metadata(directory) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Ok((0, 0, HashSet::new()));
        }
        Err(error) => return Err(format!("Falha ao acessar diretório de {label}: {error}")),
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err(format!(
            "O diretório de {label} não é um diretório gerenciado válido."
        ));
    }

    let entries = fs::read_dir(directory)
        .map_err(|error| format!("Falha ao listar diretório de {label}: {error}"))?;
    let mut count = 0usize;
    let mut size = 0u64;
    let mut filenames = HashSet::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("Falha ao ler diretório de {label}: {error}"))?;
        let entry_metadata = fs::symlink_metadata(entry.path())
            .map_err(|error| format!("Falha ao verificar arquivo de {label}: {error}"))?;
        if entry_metadata.file_type().is_symlink() {
            warnings.push(format!(
                "Um link simbólico foi ignorado no diretório de {label}."
            ));
        } else if entry_metadata.is_file() {
            count = count.saturating_add(1);
            size = size.saturating_add(entry_metadata.len());
            if let Some(filename) = entry.file_name().to_str() {
                filenames.insert(filename.to_string());
            }
        } else if entry_metadata.is_dir() {
            warnings.push(format!(
                "Uma subpasta inesperada foi ignorada no diretório de {label}."
            ));
        }
    }
    Ok((count, size, filenames))
}

fn scan_backups(
    directory: &Path,
    warnings: &mut Vec<String>,
) -> Result<StorageBackupSummary, String> {
    let metadata = match fs::symlink_metadata(directory) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Ok(StorageBackupSummary {
                directory_path: directory.to_string_lossy().into_owned(),
                count: 0,
                size_bytes: 0,
            });
        }
        Err(error) => return Err(format!("Falha ao acessar diretório de backups: {error}")),
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("O diretório de backups não é um diretório gerenciado válido.".to_string());
    }

    let entries = fs::read_dir(directory)
        .map_err(|error| format!("Falha ao listar diretório de backups: {error}"))?;
    let mut count = 0usize;
    let mut size_bytes = 0u64;
    for entry in entries {
        let entry = entry.map_err(|error| format!("Falha ao ler diretório de backups: {error}"))?;
        let entry_metadata = fs::symlink_metadata(entry.path())
            .map_err(|error| format!("Falha ao verificar arquivo de backup: {error}"))?;
        if entry_metadata.file_type().is_symlink() {
            warnings.push("Um link simbólico foi ignorado no diretório de backups.".to_string());
        } else if entry_metadata.is_file()
            && entry
                .path()
                .extension()
                .and_then(|extension| extension.to_str())
                .is_some_and(|extension| extension.eq_ignore_ascii_case("opd"))
        {
            count = count.saturating_add(1);
            size_bytes = size_bytes.saturating_add(entry_metadata.len());
        }
    }
    Ok(StorageBackupSummary {
        directory_path: directory.to_string_lossy().into_owned(),
        count,
        size_bytes,
    })
}

fn managed_attachment_filename(stored_path: &str) -> Option<String> {
    let mut components = Path::new(stored_path).components();
    if !matches!(components.next(), Some(Component::Normal(part)) if part == "attachments") {
        return None;
    }
    let filename = match components.next() {
        Some(Component::Normal(filename)) => filename.to_string_lossy().into_owned(),
        _ => return None,
    };
    if components.next().is_some() {
        return None;
    }
    Some(filename)
}

#[cfg(test)]
mod tests {
    use std::{fs, path::PathBuf, sync::Mutex};

    use rusqlite::Connection;
    use uuid::Uuid;

    use crate::database::AppDatabase;

    use super::inspect;

    #[test]
    fn reports_sizes_paths_backups_and_attachment_inconsistencies() {
        let directory = std::env::temp_dir().join(format!("opd-storage-test-{}", Uuid::new_v4()));
        fs::create_dir_all(directory.join("attachments")).expect("create attachments directory");
        fs::create_dir_all(directory.join("backups")).expect("create backups directory");
        fs::write(
            directory.join("attachments/present.txt"),
            b"managed attachment",
        )
        .expect("write tracked attachment");
        fs::write(
            directory.join("attachments/orphan.txt"),
            b"untracked attachment",
        )
        .expect("write untracked attachment");
        fs::write(directory.join("backups/safety.opd"), b"backup data").expect("write backup");
        fs::write(directory.join("backups/temporary.tmp"), b"ignored file")
            .expect("write non-backup file");

        let database_path = directory.join("opd.sqlite3");
        let mut connection = Connection::open(&database_path).expect("open database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        connection
            .execute(
                "INSERT INTO notes (id, title) VALUES ('note-1', 'Storage test')",
                [],
            )
            .expect("insert test note");
        connection
            .execute(
                "INSERT INTO attachments (id, note_id, filename, file_path, mime_type, size_bytes)
                 VALUES ('attachment-1', 'note-1', 'present.txt', 'attachments/present.txt', 'text/plain', 18),
                        ('attachment-2', 'note-1', 'missing.txt', 'attachments/missing.txt', 'text/plain', 12)",
                [],
            )
            .expect("insert attachment records");
        drop(connection);

        let database = AppDatabase {
            connection: Mutex::new(Connection::open(&database_path).expect("reopen database")),
            operation_lock: Mutex::new(()),
            path: PathBuf::from(&database_path),
        };
        let info = inspect(&database).expect("inspect storage");
        assert_eq!(info.database_path, database_path.to_string_lossy());
        assert_eq!(info.attachment_count, 2);
        assert_eq!(info.attachment_record_count, 2);
        assert_eq!(
            info.attachment_size_bytes,
            b"managed attachment".len() as u64 + b"untracked attachment".len() as u64
        );
        assert_eq!(info.backups.count, 1);
        assert_eq!(info.backups.size_bytes, b"backup data".len() as u64);
        assert_eq!(
            info.total_size_bytes,
            info.database_size_bytes + info.attachment_size_bytes + info.backups.size_bytes
        );
        assert!(
            info.warnings
                .iter()
                .any(|warning| warning.contains("arquivos ausentes"))
        );
        assert!(
            info.warnings
                .iter()
                .any(|warning| warning.contains("não possuem registro"))
        );

        drop(database);
        fs::remove_dir_all(directory).expect("remove temporary storage directory");
    }
}
