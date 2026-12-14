use std::{
    fs,
    path::{Path, PathBuf},
    time::SystemTime,
};

use time::format_description::well_known::Rfc3339;

use crate::database::AppDatabase;

use super::{
    models::{BackupDeletionFailure, BackupDeletionResult, ManagedBackup},
    validation::data_directory,
};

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
