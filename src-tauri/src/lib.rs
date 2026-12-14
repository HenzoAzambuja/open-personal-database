use tauri::Manager;

mod commands;
mod database;
mod models;
mod repositories;
mod services;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        // Inicializa a conexão com o SQLite
        .setup(|app| {
            let db = database::AppDatabase::initialize(app.handle())?;

            // Disponibiliza o banco para os comandos
            app.manage(db);

            Ok(())
        })
        // Registra os comandos disponíveis para o frontend
        .invoke_handler(tauri::generate_handler![
            commands::backup::create_backup,
            commands::backup::list_managed_backups,
            commands::backup::delete_managed_backup,
            commands::backup::delete_all_managed_backups,
            commands::backup::inspect_backup,
            commands::backup::restore_backup,
            commands::database::get_database_status,
            commands::storage::get_storage_info,
            commands::notes::list_notes,
            commands::notes::get_note,
            commands::notes::list_note_backlinks,
            commands::notes::list_note_link_resolutions,
            commands::notes::resolve_note_title_link,
            commands::notes::list_recent_notes,
            commands::notes::create_note,
            commands::notes::update_note,
            commands::notes::delete_note,
            commands::notes::list_favorite_notes,
            commands::notes::list_project_notes,
            commands::notes::list_tag_notes,
            commands::notes::list_note_project_ids,
            commands::notes::list_note_tag_ids,
            commands::notes::search_notes,
            commands::search::search_all,
            commands::search::rebuild_search_index,
            commands::notes::set_note_favorite,
            commands::note_templates::list_note_templates,
            commands::note_templates::create_note_template,
            commands::note_templates::update_note_template,
            commands::note_templates::delete_note_template,
            commands::folders::list_folders,
            commands::folders::create_folder,
            commands::folders::rename_folder,
            commands::folders::delete_folder,
            commands::projects::list_projects,
            commands::projects::list_project_summaries,
            commands::projects::get_project_summary,
            commands::projects::create_project,
            commands::projects::update_project,
            commands::projects::delete_project,
            commands::projects::associate_note_to_project,
            commands::projects::remove_note_from_project,
            commands::tasks::create_task,
            commands::tasks::list_tasks,
            commands::tasks::list_project_tasks,
            commands::tasks::get_task,
            commands::tasks::update_task,
            commands::tasks::update_task_status,
            commands::tasks::delete_task,
            commands::tasks::get_dashboard_data,
            commands::tags::list_tags,
            commands::tags::create_tag,
            commands::tags::rename_tag,
            commands::tags::delete_tag,
            commands::tags::add_tag_to_note,
            commands::tags::remove_tag_from_note,
            commands::attachments::list_note_attachments,
            commands::attachments::add_attachment,
            commands::attachments::add_dropped_attachment,
            commands::attachments::get_attachment,
            commands::attachments::get_attachment_metadata,
            commands::attachments::delete_attachment,
            commands::attachments::open_attachment_externally,
            commands::attachments::export_attachment
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao executar o aplicativo");
}
