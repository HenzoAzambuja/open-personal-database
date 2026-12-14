use crate::{
    database::AppDatabase,
    models::{note::Note, note_link::NoteLinkResolution},
    repositories::{attachment_repository, folder_repository, note_repository},
    services::attachment_service,
};
use uuid::Uuid;

fn required_text(value: &str, label: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(format!("{label} não pode ficar vazio."));
    }
    Ok(value.to_string())
}

pub fn list(db: &AppDatabase) -> Result<Vec<Note>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::list(&connection).map_err(|error| format!("Falha ao listar notas: {error}"))
}

pub fn get(db: &AppDatabase, id: &str) -> Result<Note, String> {
    let mut connection = db.connection.lock().map_err(|error| error.to_string())?;
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let note = note_repository::get(&transaction, id)
        .map_err(|error| format!("Falha ao carregar nota: {error}"))?
        .ok_or_else(|| "A nota solicitada não existe.".to_string())?;
    note_repository::record_opened(&transaction, id)
        .map_err(|error| format!("Falha ao registrar nota recente: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Falha ao confirmar a abertura da nota: {error}"))?;
    Ok(note)
}

pub fn backlinks(db: &AppDatabase, target_id: &str) -> Result<Vec<Note>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    let target = note_repository::get(&connection, target_id)
        .map_err(|error| format!("Falha ao carregar a nota de destino: {error}"))?
        .ok_or_else(|| "A nota de destino não existe.".to_string())?;
    note_repository::backlinks(&connection, &target.id, &target.title)
        .map_err(|error| format!("Falha ao localizar backlinks: {error}"))
}

pub fn link_resolutions(
    db: &AppDatabase,
    source_note_id: &str,
) -> Result<Vec<NoteLinkResolution>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if note_repository::get(&connection, source_note_id)
        .map_err(|error| format!("Falha ao validar a nota de origem: {error}"))?
        .is_none()
    {
        return Err("A nota de origem não existe.".to_string());
    }
    note_repository::link_resolutions(&connection, source_note_id)
        .map_err(|error| format!("Falha ao carregar referências da nota: {error}"))
}

pub fn bind_title_link(
    db: &AppDatabase,
    source_note_id: &str,
    target_title: &str,
    target_note_id: &str,
) -> Result<(), String> {
    let target_title = required_text(target_title, "O título da referência")?;
    let mut connection = db.connection.lock().map_err(|error| error.to_string())?;
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let source = note_repository::get(&transaction, source_note_id)
        .map_err(|error| format!("Falha ao validar a nota de origem: {error}"))?
        .ok_or_else(|| "A nota de origem não existe.".to_string())?;
    let target = note_repository::get(&transaction, target_note_id)
        .map_err(|error| format!("Falha ao validar a nota de destino: {error}"))?
        .ok_or_else(|| "A nota de destino não existe.".to_string())?;
    if target.title.trim().to_lowercase() != target_title.trim().to_lowercase() {
        return Err("A nota selecionada não corresponde ao título da referência.".to_string());
    }
    let bound = note_repository::bind_title_links(
        &transaction,
        source_note_id,
        &target_title,
        target_note_id,
        &source.content,
    )
    .map_err(|error| format!("Falha ao vincular referência à nota: {error}"))?;
    if bound == 0 {
        return Err("A referência não existe mais no conteúdo da nota.".to_string());
    }
    transaction
        .commit()
        .map_err(|error| format!("Falha ao confirmar o vínculo da referência: {error}"))?;
    Ok(())
}

pub fn recent(db: &AppDatabase) -> Result<Vec<Note>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::recent(&connection)
        .map_err(|error| format!("Falha ao carregar notas recentes: {error}"))
}

pub fn search(db: &AppDatabase, query: &str) -> Result<Vec<Note>, String> {
    let query = query.trim();
    if query.is_empty() {
        return list(db);
    }
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::search(&connection, query).map_err(|error| format!("Falha na busca: {error}"))
}

pub fn favorites(db: &AppDatabase) -> Result<Vec<Note>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::favorites(&connection)
        .map_err(|error| format!("Falha ao listar favoritas: {error}"))
}

pub fn in_project(db: &AppDatabase, project_id: &str) -> Result<Vec<Note>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::in_project(&connection, project_id)
        .map_err(|error| format!("Falha ao carregar notas do projeto: {error}"))
}

pub fn with_tag(db: &AppDatabase, tag_id: &str) -> Result<Vec<Note>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::with_tag(&connection, tag_id)
        .map_err(|error| format!("Falha ao carregar notas da tag: {error}"))
}

pub fn project_ids(db: &AppDatabase, note_id: &str) -> Result<Vec<String>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::project_ids(&connection, note_id)
        .map_err(|error| format!("Falha ao carregar projetos da nota: {error}"))
}

pub fn tag_ids(db: &AppDatabase, note_id: &str) -> Result<Vec<String>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::tag_ids(&connection, note_id)
        .map_err(|error| format!("Falha ao carregar tags da nota: {error}"))
}

pub fn create(
    db: &AppDatabase,
    title: &str,
    content: &str,
    folder_id: Option<&str>,
) -> Result<Note, String> {
    let title = required_text(title, "O título")?;
    let mut connection = db.connection.lock().map_err(|error| error.to_string())?;
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    if let Some(folder_id) = folder_id {
        if !folder_repository::exists(&transaction, folder_id)
            .map_err(|error| format!("Falha ao validar a pasta: {error}"))?
        {
            return Err("A pasta selecionada não existe.".to_string());
        }
    }
    let id = Uuid::new_v4().to_string();
    note_repository::create(&transaction, &id, folder_id, &title, content)
        .map_err(|error| format!("Falha ao criar nota: {error}"))?;
    note_repository::sync_title_links(&transaction, &id, content)
        .map_err(|error| format!("Falha ao resolver referências da nota criada: {error}"))?;
    note_repository::resolve_unmapped_title_links(&transaction)
        .map_err(|error| format!("Falha ao atualizar referências por título: {error}"))?;
    note_repository::record_opened(&transaction, &id)
        .map_err(|error| format!("Falha ao registrar nota recente: {error}"))?;
    let note = note_repository::get(&transaction, &id)
        .map_err(|error| format!("Falha ao carregar a nota criada: {error}"))?
        .ok_or_else(|| "A nota foi criada, mas não pôde ser carregada.".to_string())?;
    transaction
        .commit()
        .map_err(|error| format!("Falha ao confirmar a criação da nota: {error}"))?;
    Ok(note)
}

pub fn update(
    db: &AppDatabase,
    id: &str,
    title: &str,
    content: &str,
    folder_id: Option<&str>,
) -> Result<Note, String> {
    let title = required_text(title, "O título")?;
    let mut connection = db.connection.lock().map_err(|error| error.to_string())?;
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let previous = note_repository::get(&transaction, id)
        .map_err(|error| format!("Falha ao validar nota antes de salvar: {error}"))?
        .ok_or_else(|| "A nota solicitada não existe.".to_string())?;
    if let Some(folder_id) = folder_id {
        if !folder_repository::exists(&transaction, folder_id)
            .map_err(|error| format!("Falha ao validar a pasta: {error}"))?
        {
            return Err("A pasta selecionada não existe.".to_string());
        }
    }
    if !note_repository::update(&transaction, id, folder_id, &title, content)
        .map_err(|error| format!("Falha ao salvar nota: {error}"))?
    {
        return Err("A nota solicitada não existe.".to_string());
    }
    note_repository::sync_title_links(&transaction, id, content)
        .map_err(|error| format!("Falha ao sincronizar referências da nota: {error}"))?;
    if previous.title != title {
        note_repository::resolve_unmapped_title_links(&transaction)
            .map_err(|error| format!("Falha ao atualizar referências por título: {error}"))?;
    }
    let note = note_repository::get(&transaction, id)
        .map_err(|error| format!("Falha ao carregar nota salva: {error}"))?
        .ok_or_else(|| "A nota foi salva, mas não pôde ser carregada.".to_string())?;
    transaction
        .commit()
        .map_err(|error| format!("Falha ao confirmar o salvamento da nota: {error}"))?;
    Ok(note)
}

pub fn set_favorite(db: &AppDatabase, id: &str, favorite: bool) -> Result<(), String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !note_repository::set_favorite(&connection, id, favorite)
        .map_err(|error| format!("Falha ao atualizar favorita: {error}"))?
    {
        return Err("A nota solicitada não existe.".to_string());
    }
    Ok(())
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let _operations = db.lock_operations()?;
    let (attachments, note_exists) = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        (
            attachment_repository::list(&connection, id)
                .map_err(|error| format!("Falha ao localizar anexos da nota: {error}"))?,
            note_repository::get(&connection, id)
                .map_err(|error| format!("Falha ao localizar nota: {error}"))?
                .is_some(),
        )
    };
    if !note_exists {
        return Err("A nota solicitada nao existe.".to_string());
    }

    let staging_dir = if attachments.is_empty() {
        None
    } else {
        let data_dir = db
            .path
            .parent()
            .ok_or_else(|| "Diretorio de dados invalido.".to_string())?;
        let path = data_dir.join(format!(".opd-note-delete-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&path)
            .map_err(|error| format!("Falha ao criar staging de exclusao: {error}"))?;
        Some(path)
    };
    let mut staged_files = Vec::new();
    for attachment in &attachments {
        let original = attachment_service::path_for_record(db, &attachment.file_path)?;
        let staged = staging_dir
            .as_ref()
            .ok_or_else(|| "Staging de anexo nao foi preparado.".to_string())?
            .join(&attachment.id);
        match std::fs::rename(&original, &staged) {
            Ok(()) => staged_files.push((original, staged)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                let rollback = restore_staged_files(&staged_files);
                if rollback.is_ok() {
                    if let Some(staging_dir) = &staging_dir {
                        let _ = std::fs::remove_dir(staging_dir);
                    }
                }
                return match rollback {
                    Ok(()) => Err(format!("Falha ao preparar exclusao do anexo: {error}")),
                    Err(rollback_error) => Err(format!(
                        "Falha ao preparar exclusao: {error}; staging preservado em {}: {rollback_error}",
                        staging_dir
                            .as_ref()
                            .map_or_else(String::new, |path| path.display().to_string())
                    )),
                };
            }
        }
    }

    let delete_result = (|| {
        let mut connection = db.connection.lock().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        if !note_repository::delete(&transaction, id)
            .map_err(|error| format!("Falha ao excluir nota: {error}"))?
        {
            return Err("A nota solicitada nao existe mais.".to_string());
        }
        note_repository::resolve_unmapped_title_links(&transaction)
            .map_err(|error| format!("Falha ao atualizar referencias: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Falha ao confirmar exclusao: {error}"))
    })();
    if let Err(error) = delete_result {
        let rollback = restore_staged_files(&staged_files);
        if rollback.is_ok() {
            if let Some(staging_dir) = &staging_dir {
                std::fs::remove_dir(staging_dir).map_err(|cleanup_error| {
                    format!(
                        "{error}; staging preservado em {}: {cleanup_error}",
                        staging_dir.display()
                    )
                })?;
            }
            return Err(error);
        }
        let rollback_error = rollback
            .err()
            .unwrap_or_else(|| "erro desconhecido".to_string());
        return Err(format!(
            "{error}; falha ao restaurar anexos do staging {}: {rollback_error}",
            staging_dir
                .as_ref()
                .map_or_else(String::new, |path| path.display().to_string())
        ));
    }

    for (_, staged) in &staged_files {
        std::fs::remove_file(staged).map_err(|error| {
            format!(
                "Nota excluida, mas falhou a limpeza segura do staging em {}: {error}",
                staged.display()
            )
        })?;
    }
    if let Some(staging_dir) = &staging_dir {
        std::fs::remove_dir(staging_dir)
            .map_err(|error| format!("Nota excluida, mas falhou a limpeza do staging: {error}"))?;
    }
    Ok(())
}

fn restore_staged_files(files: &[(std::path::PathBuf, std::path::PathBuf)]) -> Result<(), String> {
    for (original, staged) in files.iter().rev() {
        if let Some(parent) = original.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|error| format!("Falha ao preparar restauracao de anexo: {error}"))?;
        }
        let mut source = std::fs::File::open(staged)
            .map_err(|error| format!("Falha ao abrir anexo em staging: {error}"))?;
        let mut destination = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(original)
            .map_err(|error| {
                format!("Falha ao restaurar sem sobrescrever arquivo existente: {error}")
            })?;
        if let Err(error) = std::io::copy(&mut source, &mut destination) {
            drop(destination);
            let _ = std::fs::remove_file(original);
            return Err(format!("Falha ao copiar anexo de staging: {error}"));
        }
        drop(destination);
        std::fs::remove_file(staged).map_err(|error| {
            format!("Anexo restaurado, mas falhou a limpeza do staging: {error}")
        })?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{fs, sync::Mutex};

    use rusqlite::Connection;

    use super::{backlinks, create, delete, get, link_resolutions, search, update};
    use crate::{database::AppDatabase, repositories::note_repository};

    #[test]
    fn deleting_note_stages_attachments_and_restores_them_when_sqlite_fails() {
        let directory =
            std::env::temp_dir().join(format!("opd-note-delete-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("create test directory");
        let database_path = directory.join("opd.sqlite3");
        let mut connection = Connection::open(&database_path).expect("open test database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        note_repository::create(&connection, "note-delete", None, "Delete", "")
            .expect("create note");
        let database = AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: database_path,
        };
        let attachment = crate::services::attachment_service::add(
            &database,
            "note-delete",
            "note.txt",
            Some("text/plain"),
            b"attachment",
        )
        .expect("create attachment");
        let file_path = directory.join(&attachment.file_path);

        {
            let connection = database.connection.lock().expect("database lock");
            connection.execute_batch(
                "CREATE TRIGGER fail_note_delete BEFORE DELETE ON notes BEGIN SELECT RAISE(ABORT, 'forced failure'); END;",
            ).expect("create failure trigger");
        }
        assert!(delete(&database, "note-delete").is_err());
        assert_eq!(
            fs::read(&file_path).expect("restored attachment"),
            b"attachment"
        );
        assert_eq!(
            crate::services::attachment_service::list(&database, "note-delete")
                .expect("list attachments")
                .len(),
            1
        );

        {
            let connection = database.connection.lock().expect("database lock");
            connection
                .execute_batch("DROP TRIGGER fail_note_delete;")
                .expect("remove failure trigger");
        }
        delete(&database, "note-delete").expect("delete note");
        assert!(!file_path.exists());
        assert!(
            crate::services::attachment_service::list(&database, "note-delete")
                .expect("list attachments")
                .is_empty()
        );
        drop(database);
        fs::remove_dir_all(directory).expect("remove test directory");
    }

    #[test]
    fn opening_a_note_records_it_in_recent_notes() {
        let connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        connection
            .execute_batch(include_str!("../../migrations/001_initial.sql"))
            .expect("apply initial schema");
        connection
            .execute_batch(include_str!("../../migrations/003_recent_notes.sql"))
            .expect("apply recent notes schema");
        note_repository::create(&connection, "opened-note", None, "Opened", "")
            .expect("create note");
        let database = AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: std::path::PathBuf::new(),
        };

        assert_eq!(
            get(&database, "opened-note").expect("open note").id,
            "opened-note"
        );
        let connection = database.connection.lock().expect("lock test database");
        assert_eq!(
            note_repository::recent(&connection).expect("load recent notes")[0].id,
            "opened-note"
        );
    }

    #[test]
    fn searching_with_an_empty_query_lists_all_notes() {
        let mut connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        note_repository::create(&connection, "first", None, "Primeira", "")
            .expect("create first note");
        note_repository::create(&connection, "second", None, "Segunda", "")
            .expect("create second note");
        let database = AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: std::path::PathBuf::new(),
        };

        let mut results = search(&database, "   ")
            .expect("search with empty query")
            .into_iter()
            .map(|note| note.id)
            .collect::<Vec<_>>();
        results.sort();
        assert_eq!(results, vec!["first", "second"]);
    }

    #[test]
    fn creating_a_title_target_assigns_uuid_and_preserves_the_reference_after_rename() {
        let mut connection = Connection::open_in_memory().expect("in-memory database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        let database = AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: std::path::PathBuf::new(),
        };

        let source =
            create(&database, "Source", "[[Python Avançado]]", None).expect("create source note");
        let target = create(&database, "Python Avançado", "", None).expect("create target note");
        assert!(uuid::Uuid::parse_str(&target.id).is_ok());
        assert_eq!(
            link_resolutions(&database, &source.id).expect("load source links")[0]
                .target_id
                .as_deref(),
            Some(target.id.as_str())
        );
        assert_eq!(
            backlinks(&database, &target.id).expect("load target backlinks")[0].id,
            source.id
        );

        update(&database, &target.id, "Python para Sistemas", "", None)
            .expect("rename target note");
        assert_eq!(
            get(&database, &source.id).expect("reload source").content,
            "[[Python Avançado]]"
        );
        assert_eq!(
            backlinks(&database, &target.id).expect("load backlinks after rename")[0].id,
            source.id
        );

        delete(&database, &target.id).expect("delete target note");
        let replacement =
            create(&database, "Python Avançado", "", None).expect("create same-title replacement");
        assert!(
            backlinks(&database, &replacement.id)
                .expect("load replacement backlinks")
                .is_empty()
        );
        assert!(
            link_resolutions(&database, &source.id)
                .expect("load unresolved link")
                .iter()
                .all(|link| link.target_id.is_none())
        );
    }
}
