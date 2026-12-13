use std::{
    fs,
    fs::OpenOptions,
    io::{self, Read},
    path::{Component, Path, PathBuf},
};

use crate::{
    database::AppDatabase, models::attachment::Attachment, repositories::attachment_repository,
};
use uuid::Uuid;

const MAX_ATTACHMENT_BYTES: usize = 50 * 1024 * 1024;

fn attachment_root(db: &AppDatabase) -> Result<PathBuf, String> {
    let data_dir = db
        .path
        .parent()
        .ok_or_else(|| "Diretório de dados da aplicação inválido.".to_string())?;
    Ok(data_dir.join("attachments"))
}

pub(crate) fn path_for_record(db: &AppDatabase, stored_path: &str) -> Result<PathBuf, String> {
    let mut components = Path::new(stored_path).components();
    let first = components.next();
    let second = components.next();
    if !matches!(first, Some(Component::Normal(part)) if part == "attachments")
        || !matches!(second, Some(Component::Normal(_)))
        || components.next().is_some()
    {
        return Err("O caminho armazenado do anexo é inválido.".to_string());
    }
    let root = attachment_root(db)?;
    let path = db
        .path
        .parent()
        .ok_or_else(|| "Diretório de dados da aplicação inválido.".to_string())?
        .join(stored_path);
    if !path.starts_with(&root) {
        return Err("O caminho do anexo está fora do diretório gerenciado.".to_string());
    }
    if let Ok(metadata) = fs::symlink_metadata(&root) {
        if metadata.file_type().is_symlink() {
            return Err("O diretório de anexos não pode ser um link simbólico.".to_string());
        }
    }
    if let Ok(metadata) = fs::symlink_metadata(&path) {
        if metadata.file_type().is_symlink() {
            return Err("O arquivo anexado não pode ser um link simbólico.".to_string());
        }
        let canonical_root = fs::canonicalize(&root)
            .map_err(|error| format!("Falha ao validar diretório de anexos: {error}"))?;
        let canonical_path = fs::canonicalize(&path)
            .map_err(|error| format!("Falha ao validar caminho do anexo: {error}"))?;
        if !canonical_path.starts_with(canonical_root) {
            return Err("O arquivo está fora do diretório gerenciado.".to_string());
        }
    }
    Ok(path)
}

pub(crate) fn recover_note_deletion_staging(db: &AppDatabase) -> Result<(), String> {
    let data_dir = db
        .path
        .parent()
        .ok_or_else(|| "DiretÃ³rio de dados da aplicaÃ§Ã£o invÃ¡lido.".to_string())?;
    for entry in fs::read_dir(data_dir)
        .map_err(|error| format!("Falha ao verificar exclusÃµes pendentes: {error}"))?
    {
        let entry = entry.map_err(|error| format!("Falha ao ler staging pendente: {error}"))?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if !name.starts_with(".opd-note-delete-") {
            continue;
        }
        let metadata = fs::symlink_metadata(entry.path())
            .map_err(|error| format!("Falha ao verificar staging pendente: {error}"))?;
        if metadata.file_type().is_symlink() || !metadata.is_dir() {
            return Err("Staging de exclusÃ£o invÃ¡lido; dados preservados.".to_string());
        }
        for staged_entry in fs::read_dir(entry.path())
            .map_err(|error| format!("Falha ao listar staging pendente: {error}"))?
        {
            let staged_entry = staged_entry
                .map_err(|error| format!("Falha ao ler arquivo em staging: {error}"))?;
            let staged_metadata = fs::symlink_metadata(staged_entry.path())
                .map_err(|error| format!("Falha ao verificar arquivo em staging: {error}"))?;
            let attachment_id = staged_entry
                .file_name()
                .to_str()
                .ok_or_else(|| {
                    "Identificador invÃ¡lido em staging; dados preservados.".to_string()
                })?
                .to_string();
            if staged_metadata.file_type().is_symlink() || !staged_metadata.is_file() {
                return Err("Entrada invÃ¡lida em staging; dados preservados.".to_string());
            }
            let attachment = {
                let connection = db.connection.lock().map_err(|error| error.to_string())?;
                attachment_repository::get(&connection, &attachment_id)
                    .map_err(|error| format!("Falha ao recuperar metadados de anexo: {error}"))?
            };
            if let Some(attachment) = attachment {
                let destination = path_for_record(db, &attachment.file_path)?;
                restore_file_without_overwrite(&staged_entry.path(), &destination)?;
            } else {
                fs::remove_file(staged_entry.path())
                    .map_err(|error| format!("Falha ao limpar anexo excluÃ­do: {error}"))?;
            }
        }
        fs::remove_dir(entry.path())
            .map_err(|error| format!("Falha ao remover staging recuperado: {error}"))?;
    }
    Ok(())
}

fn restore_file_without_overwrite(staged_path: &Path, destination: &Path) -> Result<(), String> {
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Falha ao preparar restauraÃ§Ã£o de anexo: {error}"))?;
    }
    let mut source = fs::File::open(staged_path)
        .map_err(|error| format!("Falha ao abrir anexo em staging: {error}"))?;
    let mut target = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destination)
        .map_err(|error| {
            format!("Falha ao restaurar anexo sem sobrescrever arquivo existente: {error}")
        })?;
    if let Err(error) = io::copy(&mut source, &mut target) {
        drop(target);
        let cleanup = fs::remove_file(destination);
        return match cleanup {
            Ok(()) => Err(format!("Falha ao copiar anexo de staging: {error}")),
            Err(cleanup_error) => Err(format!(
                "Falha ao copiar anexo de staging: {error}; falha ao limpar cÃ³pia parcial: {cleanup_error}"
            )),
        };
    }
    drop(target);
    fs::remove_file(staged_path)
        .map_err(|error| format!("Anexo restaurado, mas nÃ£o foi possÃ­vel limpar staging: {error}"))
}

fn safe_filename(filename: &str) -> Result<String, String> {
    let filename = filename.trim();
    if filename.is_empty() || filename.len() > 240 {
        return Err("O nome do arquivo é inválido.".to_string());
    }
    if filename.contains('/') || filename.contains('\\') || filename.chars().any(char::is_control) {
        return Err(
            "O nome do arquivo não pode conter caminhos ou caracteres de controle.".to_string(),
        );
    }
    let cleaned: String = filename
        .chars()
        .map(|character| {
            if character.is_alphanumeric() || matches!(character, '.' | '_' | '-' | ' ') {
                character
            } else {
                '_'
            }
        })
        .collect();
    let cleaned = cleaned.trim_matches([' ', '.']);
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return Err("O nome do arquivo é inválido.".to_string());
    }
    Ok(cleaned.to_string())
}

fn validate_attachment_size(size: u64) -> Result<(), String> {
    if size == 0 || size > MAX_ATTACHMENT_BYTES as u64 {
        return Err("O anexo deve ter conteúdo e não pode exceder 50 MiB.".to_string());
    }
    Ok(())
}

pub fn list(db: &AppDatabase, note_id: &str) -> Result<Vec<Attachment>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    attachment_repository::list(&connection, note_id)
        .map_err(|error| format!("Falha ao listar anexos: {error}"))
}

pub fn add(
    db: &AppDatabase,
    note_id: &str,
    filename: &str,
    mime_type: Option<&str>,
    bytes: &[u8],
) -> Result<Attachment, String> {
    let _operations = db.lock_operations()?;
    validate_attachment_size(bytes.len() as u64)?;
    let filename = safe_filename(filename)?;
    let detected_mime = detect_mime(&filename, mime_type, bytes)?;
    let id = Uuid::new_v4().to_string();
    let stored_name = format!("{id}-{filename}");
    let stored_path = format!("attachments/{stored_name}");
    let root = attachment_root(db)?;
    fs::create_dir_all(&root)
        .map_err(|error| format!("Falha ao preparar diretório de anexos: {error}"))?;
    let path = path_for_record(db, &stored_path)?;
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| format!("Falha ao criar arquivo anexado: {error}"))?;
    if let Err(error) = std::io::Write::write_all(&mut file, bytes) {
        drop(file);
        return match fs::remove_file(&path) {
            Ok(()) => Err(format!("Falha ao gravar arquivo anexado: {error}")),
            Err(cleanup_error) => Err(format!(
                "Falha ao gravar arquivo anexado: {error}; também falhou a limpeza do arquivo incompleto: {cleanup_error}"
            )),
        };
    }

    let attachment = Attachment {
        id: id.clone(),
        note_id: note_id.to_string(),
        filename,
        file_path: stored_path,
        mime_type: Some(detected_mime),
        size_bytes: Some(bytes.len() as i64),
        created_at: String::new(),
    };
    let insert_result = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        attachment_repository::create(&connection, &attachment).map_err(|error| {
            format!("Falha ao registrar anexo (verifique se a nota existe): {error}")
        })
    };
    if let Err(error) = insert_result {
        if let Err(cleanup_error) = fs::remove_file(&path) {
            return Err(format!(
                "{error}; também não foi possível limpar o arquivo: {cleanup_error}"
            ));
        }
        return Err(error);
    }

    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    attachment_repository::get(&connection, &id)
        .map_err(|error| format!("Falha ao carregar anexo: {error}"))?
        .ok_or_else(|| "O anexo foi registrado, mas não pôde ser carregado.".to_string())
}

pub fn add_from_path(
    db: &AppDatabase,
    note_id: &str,
    source_path: &str,
) -> Result<Attachment, String> {
    let requested_path = Path::new(source_path);
    let requested_metadata = fs::symlink_metadata(requested_path)
        .map_err(|error| format!("Falha ao localizar arquivo descartado: {error}"))?;
    if requested_metadata.file_type().is_symlink() || !requested_metadata.is_file() {
        return Err(
            "O item descartado precisa ser um arquivo regular, sem link simbólico.".to_string(),
        );
    }
    let canonical_path = fs::canonicalize(requested_path)
        .map_err(|error| format!("Falha ao resolver arquivo descartado: {error}"))?;
    let filename = canonical_path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| {
            "O nome do arquivo descartado não é válido para este sistema.".to_string()
        })?;
    let source = fs::File::open(&canonical_path)
        .map_err(|error| format!("Falha ao abrir arquivo descartado: {error}"))?;
    let metadata = source
        .metadata()
        .map_err(|error| format!("Falha ao verificar arquivo descartado: {error}"))?;
    if !metadata.is_file() {
        return Err("O item descartado não é um arquivo regular.".to_string());
    }
    validate_attachment_size(metadata.len())?;
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    source
        .take(MAX_ATTACHMENT_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("Falha ao ler arquivo descartado: {error}"))?;
    validate_attachment_size(bytes.len() as u64)?;
    add(db, note_id, filename, None, &bytes)
}

pub fn metadata(db: &AppDatabase, id: &str) -> Result<Attachment, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    attachment_repository::get(&connection, id)
        .map_err(|error| format!("Falha ao localizar anexo: {error}"))?
        .ok_or_else(|| "O anexo solicitado nao existe.".to_string())
}

pub fn read_bytes(db: &AppDatabase, id: &str) -> Result<Vec<u8>, String> {
    let _operations = db.lock_operations()?;
    let attachment = metadata(db, id)?;
    let path = path_for_record(db, &attachment.file_path)?;
    let metadata =
        fs::metadata(&path).map_err(|error| format!("Falha ao verificar anexo: {error}"))?;
    validate_attachment_size(metadata.len())?;
    fs::read(path).map_err(|error| format!("Falha ao ler anexo: {error}"))
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let _operations = db.lock_operations()?;
    let attachment = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        attachment_repository::get(&connection, id)
            .map_err(|error| format!("Falha ao localizar anexo: {error}"))?
            .ok_or_else(|| "O anexo solicitado não existe.".to_string())?
    };
    let path = path_for_record(db, &attachment.file_path)?;
    let staged_path = attachment_root(db)?
        .parent()
        .ok_or_else(|| "Diretório de dados da aplicação inválido.".to_string())?
        .join(format!(".opd-delete-{}.tmp", Uuid::new_v4()));
    let staged = match fs::rename(&path, &staged_path) {
        Ok(()) => true,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(format!("Falha ao preparar exclusão do anexo: {error}")),
    };
    let result = (|| {
        let mut connection = db.connection.lock().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        if !attachment_repository::delete(&transaction, id)
            .map_err(|error| format!("Falha ao excluir registro do anexo: {error}"))?
        {
            return Err("O registro do anexo não existe mais.".to_string());
        }
        transaction
            .commit()
            .map_err(|error| format!("Falha ao confirmar exclusão do anexo: {error}"))
    })();
    if let Err(error) = result {
        if staged {
            fs::rename(&staged_path, &path).map_err(|restore_error| {
                format!("{error}; falha ao restaurar arquivo anexado: {restore_error}")
            })?;
        }
        return Err(error);
    }
    if staged {
        fs::remove_file(&staged_path).map_err(|error| {
            format!("Registro excluído, mas falhou a limpeza do arquivo temporário: {error}")
        })?;
    }
    Ok(())
}

pub fn managed_path(db: &AppDatabase, id: &str) -> Result<String, String> {
    let _operations = db.lock_operations()?;
    let attachment = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        attachment_repository::get(&connection, id)
            .map_err(|error| format!("Falha ao localizar anexo: {error}"))?
            .ok_or_else(|| "O anexo solicitado nao existe.".to_string())?
    };
    let path = path_for_record(db, &attachment.file_path)?;
    let extension = Path::new(&attachment.filename)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let expected_mime = match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "pdf" => "application/pdf",
        "txt" => "text/plain",
        "md" | "markdown" => "text/markdown",
        "csv" => "text/csv",
        "json" => "application/json",
        _ => return Err("Este tipo de anexo nao pode ser aberto externamente.".to_string()),
    };
    if attachment.mime_type.as_deref() != Some(expected_mime) {
        return Err(
            "O tipo declarado do anexo nao corresponde a um formato externo permitido.".to_string(),
        );
    }
    let canonical_path = fs::canonicalize(path)
        .map_err(|error| format!("Falha ao resolver arquivo anexado: {error}"))?;
    let mut file = fs::File::open(&canonical_path)
        .map_err(|error| format!("Falha ao verificar conteudo do anexo: {error}"))?;
    let mut sample = Vec::new();
    file.by_ref()
        .take(8192)
        .read_to_end(&mut sample)
        .map_err(|error| format!("Falha ao validar conteudo do anexo: {error}"))?;
    let content_matches = match expected_mime {
        "image/png" => sample.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => sample.starts_with(b"\xff\xd8\xff"),
        "image/gif" => sample.starts_with(b"GIF87a") || sample.starts_with(b"GIF89a"),
        "image/webp" => sample.len() >= 12 && &sample[..4] == b"RIFF" && &sample[8..12] == b"WEBP",
        "application/pdf" => sample.starts_with(b"%PDF-"),
        _ => !sample.contains(&0) && std::str::from_utf8(&sample).is_ok(),
    };
    if !content_matches {
        return Err("A extensao e o MIME type nao correspondem ao conteudo do anexo.".to_string());
    }
    Ok(canonical_path.to_string_lossy().into_owned())
}

pub fn export(db: &AppDatabase, id: &str, destination: &str) -> Result<(), String> {
    let _operations = db.lock_operations()?;
    let source = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        let attachment = attachment_repository::get(&connection, id)
            .map_err(|error| format!("Falha ao localizar anexo: {error}"))?
            .ok_or_else(|| "O anexo solicitado não existe.".to_string())?;
        path_for_record(db, &attachment.file_path)?
    };
    let destination = PathBuf::from(destination);
    let mut input = fs::File::open(&source)
        .map_err(|error| format!("Falha ao ler anexo para exportação: {error}"))?;
    let mut output = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&destination)
        .map_err(|error| {
            format!("Falha ao criar cópia exportada (o destino pode já existir): {error}")
        })?;
    if let Err(error) = io::copy(&mut input, &mut output) {
        drop(output);
        return match fs::remove_file(&destination) {
            Ok(()) => Err(format!("Falha ao exportar anexo: {error}")),
            Err(cleanup_error) => Err(format!(
                "Falha ao exportar anexo: {error}; também falhou a limpeza da cópia incompleta: {cleanup_error}"
            )),
        };
    }
    Ok(())
}

fn detect_mime(filename: &str, declared: Option<&str>, bytes: &[u8]) -> Result<String, String> {
    let extension = Path::new(filename)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let detected = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(("image/png", &["png"][..]))
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some(("image/jpeg", &["jpg", "jpeg"][..]))
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some(("image/gif", &["gif"][..]))
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("image/webp", &["webp"][..]))
    } else if bytes.starts_with(b"%PDF-") {
        Some(("application/pdf", &["pdf"][..]))
    } else {
        None
    };
    if let Some((mime, extensions)) = detected {
        if !extensions.contains(&extension.as_str()) {
            return Err("A extensão do arquivo não corresponde ao conteúdo detectado.".to_string());
        }
        if declared.is_some_and(|value| {
            !value.is_empty() && value != mime && value != "application/octet-stream"
        }) {
            return Err(
                "O MIME type informado não corresponde ao conteúdo do arquivo.".to_string(),
            );
        }
        return Ok(mime.to_string());
    }
    if declared.is_some_and(|value| value.starts_with("image/") || value == "application/pdf") {
        return Err("O conteúdo não corresponde ao tipo visual declarado.".to_string());
    }
    if extension == "svg" {
        return Err(
            "SVG não é aceito porque este app não sanitiza conteúdo ativo nesse formato."
                .to_string(),
        );
    }
    let text_extensions = ["txt", "md", "markdown", "csv", "json"];
    if text_extensions.contains(&extension.as_str())
        && !bytes.contains(&0)
        && std::str::from_utf8(bytes).is_ok()
    {
        return Ok(match extension.as_str() {
            "md" | "markdown" => "text/markdown",
            "csv" => "text/csv",
            "json" => "application/json",
            _ => "text/plain",
        }
        .to_string());
    }
    Ok("application/octet-stream".to_string())
}

#[cfg(test)]
mod tests {
    use std::{fs, path::PathBuf, sync::Mutex};

    use rusqlite::Connection;
    use uuid::Uuid;

    use super::{
        MAX_ATTACHMENT_BYTES, add, add_from_path, delete, detect_mime, export, list, managed_path,
        path_for_record, read_bytes, safe_filename, validate_attachment_size,
    };
    use crate::database::AppDatabase;

    #[test]
    fn rejects_paths_and_control_characters_as_filenames() {
        assert!(safe_filename("report.pdf").is_ok());
        assert!(safe_filename("../outside.txt").is_err());
        assert!(safe_filename("folder\\outside.txt").is_err());
        assert!(safe_filename("bad\nname.txt").is_err());
    }

    #[test]
    fn stored_attachment_paths_must_remain_under_the_managed_directory() {
        let database = AppDatabase {
            connection: Mutex::new(Connection::open_in_memory().expect("in-memory database")),
            operation_lock: Mutex::new(()),
            path: PathBuf::from(r"C:\opd\data\opd.sqlite3"),
        };
        assert!(path_for_record(&database, "attachments/file.pdf").is_ok());
        assert!(path_for_record(&database, "attachments/../../outside.pdf").is_err());
        assert!(path_for_record(&database, r"C:\outside.pdf").is_err());
    }

    #[test]
    fn visualizable_types_are_detected_from_file_content() {
        assert_eq!(
            detect_mime("image.png", None, b"\x89PNG\r\n\x1a\nrest").unwrap(),
            "image/png"
        );
        assert_eq!(
            detect_mime("file.pdf", None, b"%PDF-1.7").unwrap(),
            "application/pdf"
        );
        assert!(detect_mime("image.jpg", None, b"not an image").is_ok());
        assert!(detect_mime("wrong.png", None, b"%PDF-1.7").is_err());
        assert!(detect_mime("wrong.txt", Some("image/png"), b"plain text").is_err());
    }

    #[test]
    fn attachment_size_limit_rejects_empty_and_oversized_files() {
        assert!(validate_attachment_size(1).is_ok());
        assert!(validate_attachment_size(MAX_ATTACHMENT_BYTES as u64).is_ok());
        assert!(validate_attachment_size(0).is_err());
        assert!(validate_attachment_size(MAX_ATTACHMENT_BYTES as u64 + 1).is_err());
    }

    #[test]
    fn attachment_crud_and_export_preserve_filesystem_database_consistency() {
        let directory =
            std::env::temp_dir().join(format!("opd-attachment-test-{}", Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("create temporary test directory");
        let database_path = directory.join("opd.sqlite3");
        let mut connection = Connection::open(&database_path).expect("test database");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("enable foreign keys");
        AppDatabase::run_migrations(&mut connection).expect("run migrations");
        connection
            .execute(
                "INSERT INTO notes (id, title) VALUES ('note-1', 'Test')",
                [],
            )
            .expect("insert note");
        drop(connection);
        let database = AppDatabase {
            connection: Mutex::new(Connection::open(&database_path).expect("reopen test database")),
            operation_lock: Mutex::new(()),
            path: database_path,
        };

        let first = add(
            &database,
            "note-1",
            "report.txt",
            Some("text/plain"),
            b"first",
        )
        .expect("add first");
        let second = add(
            &database,
            "note-1",
            "report.txt",
            Some("text/plain"),
            b"second",
        )
        .expect("add second");
        assert_ne!(first.id, second.id);
        assert_eq!(
            list(&database, "note-1").expect("list attachments").len(),
            2
        );
        assert_eq!(
            read_bytes(&database, &first.id).expect("read attachment"),
            b"first"
        );
        let resolved_path = managed_path(&database, &first.id).expect("resolve managed path");
        assert!(
            resolved_path.ends_with(&first.file_path.replace('/', std::path::MAIN_SEPARATOR_STR))
        );
        assert!(managed_path(&database, "missing-attachment").is_err());
        let active_content = add(
            &database,
            "note-1",
            "active.html",
            Some("text/html"),
            b"<script>alert(1)</script>",
        )
        .expect("store non-previewable active content");
        assert!(managed_path(&database, &active_content.id).is_err());

        let output_path = directory.join("export.txt");
        export(
            &database,
            &first.id,
            output_path.to_str().expect("export path"),
        )
        .expect("export attachment");
        assert_eq!(
            fs::read(&output_path).expect("read exported file"),
            b"first"
        );
        assert!(
            export(
                &database,
                &second.id,
                output_path.to_str().expect("export path")
            )
            .is_err()
        );

        let dropped_path = directory.join("dropped.txt");
        fs::write(&dropped_path, b"native drop").expect("write dropped file");
        let dropped = add_from_path(
            &database,
            "note-1",
            dropped_path.to_str().expect("dropped path"),
        )
        .expect("add dropped file");
        assert_eq!(dropped.filename, "dropped.txt");
        assert_eq!(
            read_bytes(&database, &dropped.id).expect("read dropped file"),
            b"native drop"
        );
        assert!(add_from_path(&database, "note-1", "missing-dropped-file.txt").is_err());

        let oversized_path = directory.join("oversized.txt");
        let oversized = fs::File::create(&oversized_path).expect("create oversized sparse file");
        oversized
            .set_len(MAX_ATTACHMENT_BYTES as u64 + 1)
            .expect("set oversized file length");
        assert!(
            add_from_path(
                &database,
                "note-1",
                oversized_path.to_str().expect("oversized path")
            )
            .is_err()
        );

        delete(&database, &first.id).expect("delete attachment");
        assert!(read_bytes(&database, &first.id).is_err());
        assert_eq!(list(&database, "note-1").expect("list remaining").len(), 3);
        assert!(!directory.join(&first.file_path).exists());
        delete(&database, &active_content.id).expect("delete active content safely");
        assert_eq!(list(&database, "note-1").expect("list safe types").len(), 2);

        drop(database);
        fs::remove_dir_all(directory).expect("remove temporary test directory");
    }
}
