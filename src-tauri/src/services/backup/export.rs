use std::{path::Path, time::Duration};

use rusqlite::{Connection, backup::Backup};
use uuid::Uuid;

use crate::database::AppDatabase;

use super::{
    models::BackupOperationResult,
    validation::{WorkDirectory, current_timestamp, data_directory, validate_export_path},
    zip::{TemporaryFile, publish_file, write_archive},
};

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

fn snapshot_database(db: &AppDatabase, destination: &Path) -> Result<(), String> {
    let connection = db
        .connection
        .lock()
        .map_err(|error| format!("Falha ao bloquear o banco para backup: {error}"))?;
    snapshot_connection(&connection, destination)
}

pub(crate) fn snapshot_connection(source: &Connection, destination: &Path) -> Result<(), String> {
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
