use tauri::{
    AppHandle, Manager, State,
    ipc::{InvokeBody, Request, Response},
};
use tauri_plugin_opener::OpenerExt;

use crate::{database::AppDatabase, models::attachment::Attachment, services::attachment_service};

#[tauri::command]
pub fn list_note_attachments(
    db: State<'_, AppDatabase>,
    note_id: String,
) -> Result<Vec<Attachment>, String> {
    attachment_service::list(&db, &note_id)
}

#[tauri::command]
pub async fn add_attachment(app: AppHandle, request: Request<'_>) -> Result<Attachment, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("O upload exige payload IPC binario.".to_string());
    };
    let header = |name: &str| -> Result<&str, String> {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .ok_or_else(|| format!("Cabecalho IPC obrigatorio ausente: {name}"))
    };
    let note_id = header("x-note-id")?.to_string();
    let filename = decode_uri_component(header("x-file-name")?)?;
    let mime_type = request
        .headers()
        .get("x-file-mime")
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        attachment_service::add(&db, &note_id, &filename, mime_type.as_deref(), &bytes)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de processamento do anexo: {error}"))?
}

fn decode_uri_component(value: &str) -> Result<String, String> {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return Err("Nome de arquivo codificado invalido.".to_string());
            }
            let hex = std::str::from_utf8(&bytes[index + 1..index + 3])
                .map_err(|_| "Nome de arquivo codificado invalido.".to_string())?;
            let byte = u8::from_str_radix(hex, 16)
                .map_err(|_| "Nome de arquivo codificado invalido.".to_string())?;
            decoded.push(byte);
            index += 3;
        } else {
            decoded.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(decoded).map_err(|_| "Nome de arquivo nao esta em UTF-8 valido.".to_string())
}

#[tauri::command]
pub async fn add_dropped_attachment(
    app: AppHandle,
    note_id: String,
    source_path: String,
) -> Result<Attachment, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        attachment_service::add_from_path(&db, &note_id, &source_path)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de leitura do anexo: {error}"))?
}

#[tauri::command]
pub fn get_attachment_metadata(
    db: State<'_, AppDatabase>,
    id: String,
) -> Result<Attachment, String> {
    attachment_service::metadata(&db, &id)
}

#[tauri::command]
pub async fn get_attachment(app: AppHandle, id: String) -> Result<Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        attachment_service::read_bytes(&db, &id)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de leitura do anexo: {error}"))??;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub fn delete_attachment(db: State<'_, AppDatabase>, id: String) -> Result<(), String> {
    attachment_service::delete(&db, &id)
}

#[tauri::command]
pub fn open_attachment_externally(
    app: tauri::AppHandle,
    db: State<'_, AppDatabase>,
    id: String,
) -> Result<(), String> {
    let path = attachment_service::managed_path(&db, &id)?;
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|error| format!("Falha ao abrir anexo externamente: {error}"))
}

#[tauri::command]
pub async fn export_attachment(
    app: AppHandle,
    id: String,
    destination: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<AppDatabase>();
        attachment_service::export(&db, &id, &destination)
    })
    .await
    .map_err(|error| format!("Falha na tarefa de exportacao do anexo: {error}"))?
}
