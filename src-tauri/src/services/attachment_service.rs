use std::{
    fs,
    path::{Component, Path, PathBuf},
};

use crate::{
    database::AppDatabase,
    models::attachment::{Attachment, AttachmentData},
    repositories::attachment_repository,
};
use uuid::Uuid;

fn attachment_root(db: &AppDatabase) -> Result<PathBuf, String> {
    let data_dir = db
        .path
        .parent()
        .ok_or_else(|| "Diretório de dados da aplicação inválido.".to_string())?;
    Ok(data_dir.join("attachments"))
}

fn path_for_record(db: &AppDatabase, stored_path: &str) -> Result<PathBuf, String> {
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
    let filename = safe_filename(filename)?;
    let id = Uuid::new_v4().to_string();
    let stored_name = format!("{id}-{filename}");
    let stored_path = format!("attachments/{stored_name}");
    let root = attachment_root(db)?;
    fs::create_dir_all(&root)
        .map_err(|error| format!("Falha ao preparar diretório de anexos: {error}"))?;
    let path = path_for_record(db, &stored_path)?;
    fs::write(&path, bytes).map_err(|error| format!("Falha ao gravar arquivo anexado: {error}"))?;

    let attachment = Attachment {
        id: id.clone(),
        note_id: note_id.to_string(),
        filename,
        file_path: stored_path,
        mime_type: mime_type.map(str::to_string),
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

pub fn read(db: &AppDatabase, id: &str) -> Result<AttachmentData, String> {
    let attachment = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        attachment_repository::get(&connection, id)
            .map_err(|error| format!("Falha ao localizar anexo: {error}"))?
            .ok_or_else(|| "O anexo solicitado não existe.".to_string())?
    };
    let path = path_for_record(db, &attachment.file_path)?;
    let bytes = fs::read(path).map_err(|error| format!("Falha ao ler anexo: {error}"))?;
    Ok(AttachmentData { attachment, bytes })
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    let attachment = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        attachment_repository::get(&connection, id)
            .map_err(|error| format!("Falha ao localizar anexo: {error}"))?
            .ok_or_else(|| "O anexo solicitado não existe.".to_string())?
    };
    let path = path_for_record(db, &attachment.file_path)?;
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("Falha ao excluir arquivo anexado: {error}")),
    }
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !attachment_repository::delete(&connection, id).map_err(|error| {
        format!("O arquivo foi removido, mas não foi possível excluir o registro: {error}")
    })? {
        return Err("O arquivo foi removido, mas o registro do anexo não existe mais.".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::Mutex};

    use rusqlite::Connection;

    use super::{path_for_record, safe_filename};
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
            path: PathBuf::from(r"C:\opd\data\opd.sqlite3"),
        };
        assert!(path_for_record(&database, "attachments/file.pdf").is_ok());
        assert!(path_for_record(&database, "attachments/../../outside.pdf").is_err());
        assert!(path_for_record(&database, r"C:\outside.pdf").is_err());
    }
}
