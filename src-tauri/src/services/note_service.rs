use crate::{
    database::AppDatabase,
    models::note::Note,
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
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_repository::get(&connection, id)
        .map_err(|error| format!("Falha ao carregar nota: {error}"))?
        .ok_or_else(|| "A nota solicitada não existe.".to_string())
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
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if let Some(folder_id) = folder_id {
        if !folder_repository::exists(&connection, folder_id)
            .map_err(|error| format!("Falha ao validar a pasta: {error}"))?
        {
            return Err("A pasta selecionada não existe.".to_string());
        }
    }
    let id = Uuid::new_v4().to_string();
    note_repository::create(&connection, &id, folder_id, &title, content)
        .map_err(|error| format!("Falha ao criar nota: {error}"))?;
    note_repository::get(&connection, &id)
        .map_err(|error| format!("Falha ao carregar a nota criada: {error}"))?
        .ok_or_else(|| "A nota foi criada, mas não pôde ser carregada.".to_string())
}

pub fn update(
    db: &AppDatabase,
    id: &str,
    title: &str,
    content: &str,
    folder_id: Option<&str>,
) -> Result<Note, String> {
    let title = required_text(title, "O título")?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if let Some(folder_id) = folder_id {
        if !folder_repository::exists(&connection, folder_id)
            .map_err(|error| format!("Falha ao validar a pasta: {error}"))?
        {
            return Err("A pasta selecionada não existe.".to_string());
        }
    }
    if !note_repository::update(&connection, id, folder_id, &title, content)
        .map_err(|error| format!("Falha ao salvar nota: {error}"))?
    {
        return Err("A nota solicitada não existe.".to_string());
    }
    note_repository::get(&connection, id)
        .map_err(|error| format!("Falha ao carregar nota salva: {error}"))?
        .ok_or_else(|| "A nota foi salva, mas não pôde ser carregada.".to_string())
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
    let attachments = {
        let connection = db.connection.lock().map_err(|error| error.to_string())?;
        attachment_repository::list(&connection, id)
            .map_err(|error| format!("Falha ao localizar anexos da nota: {error}"))?
    };
    for attachment in attachments {
        attachment_service::delete(db, &attachment.id)?;
    }
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if !note_repository::delete(&connection, id)
        .map_err(|error| format!("Falha ao excluir nota: {error}"))?
    {
        return Err("A nota solicitada não existe.".to_string());
    }
    Ok(())
}
