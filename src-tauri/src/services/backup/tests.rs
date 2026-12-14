use std::{
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};

use rusqlite::Connection;
use zip::{ZipWriter, write::SimpleFileOptions};

use super::{
    constants::{CURRENT_SCHEMA_VERSION, MIN_SUPPORTED_SCHEMA_VERSION},
    delete_all_managed, delete_managed, export, inspect, list_managed, restore,
    schema_upgrade::{sqlite_object_names, upgrade_backup_database},
    validation::validate_attachment_name,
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
            time::OffsetDateTime::parse(created_at, &time::format_description::well_known::Rfc3339)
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
    let storage = crate::services::storage_service::inspect(&database).expect("inspect storage");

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
        .execute_batch(include_str!("../../../migrations/001_initial.sql"))
        .expect("base schema");
    connection
        .execute_batch(include_str!("../../../migrations/002_query_indexes.sql"))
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
        .execute_batch(include_str!("../../../migrations/001_initial.sql"))
        .expect("initial migration");
    connection
        .execute_batch(include_str!("../../../migrations/002_query_indexes.sql"))
        .expect("index migration");
    connection
        .pragma_update(None, "user_version", MIN_SUPPORTED_SCHEMA_VERSION)
        .expect("old schema version");
    drop(connection);

    upgrade_backup_database(&database_path, MIN_SUPPORTED_SCHEMA_VERSION)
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
        include_str!("../../../migrations/001_initial.sql"),
        include_str!("../../../migrations/002_query_indexes.sql"),
        include_str!("../../../migrations/003_recent_notes.sql"),
        include_str!("../../../migrations/004_tasks.sql"),
        include_str!("../../../migrations/005_search_fts.sql"),
        include_str!("../../../migrations/006_note_links.sql"),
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
        connection
            .execute(
                "INSERT INTO notes(id, title, content) VALUES ('live-note', 'Preserved', 'live')",
                [],
            )
            .expect("insert live note");
    }
    let sentinel_path = live_dir.join("attachments/sentinel.txt");
    fs::write(&sentinel_path, b"preserved attachment directory").expect("write sentinel");

    let incoming_database_path = directory.0.join("incoming-v2.sqlite3");
    let incoming = Connection::open(&incoming_database_path).expect("create incoming database");
    incoming
        .execute_batch(include_str!("../../../migrations/001_initial.sql"))
        .expect("apply schema 1");
    incoming
        .execute_batch(include_str!("../../../migrations/002_query_indexes.sql"))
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
        include_str!("../../../migrations/001_initial.sql"),
        include_str!("../../../migrations/002_query_indexes.sql"),
        include_str!("../../../migrations/003_recent_notes.sql"),
        include_str!("../../../migrations/004_tasks.sql"),
        include_str!("../../../migrations/005_search_fts.sql"),
        include_str!("../../../migrations/006_note_links.sql"),
        include_str!("../../../migrations/007_search_row_mapping.sql"),
    ] {
        connection
            .execute_batch(migration)
            .expect("apply legacy migration");
    }
    connection
        .pragma_update(None, "user_version", 7)
        .expect("set schema version");
    connection
        .execute(
            "INSERT INTO notes (id, title, content) VALUES ('legacy-note', 'Legacy', 'Preserved')",
            [],
        )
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
            .execute_batch(include_str!("../../../migrations/001_initial.sql"))
            .expect("001");
        connection
            .execute_batch(include_str!("../../../migrations/002_query_indexes.sql"))
            .expect("002");
        connection
            .execute_batch(include_str!("../../../migrations/003_recent_notes.sql"))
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

    restore(&live_db, archive_path.to_str().expect("archive path")).expect("restore legacy backup");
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
