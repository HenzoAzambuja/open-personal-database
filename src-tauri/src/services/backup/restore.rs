use std::{fs, path::Path, time::Duration};

use rusqlite::{Connection, OpenFlags, backup::Backup};
use uuid::Uuid;

use crate::database::AppDatabase;

use super::{
    constants::CURRENT_SCHEMA_VERSION,
    export::snapshot_connection,
    models::BackupOperationResult,
    validation::{
        WorkDirectory, create_managed_directory, current_timestamp, data_directory,
        reject_symlink_if_present, validate_import_path,
    },
    zip::{TemporaryFile, extract_and_validate, publish_file, write_archive},
};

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
