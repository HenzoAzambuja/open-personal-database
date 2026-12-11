use rusqlite::Connection;
use std::{fs, path::PathBuf, sync::Mutex, time::Duration};
use tauri::{AppHandle, Manager};

pub struct AppDatabase {
    pub connection: Mutex<Connection>,
    pub path: PathBuf,
}

impl AppDatabase {
    pub fn initialize(app: &AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        // Obtém o diretório de dados da aplicação
        let data_dir = app.path().app_data_dir()?;

        // Cria o diretório caso ainda não exista
        fs::create_dir_all(&data_dir)?;

        // Caminho do banco de dados
        let db_path = data_dir.join("opd.sqlite3");

        // Abre ou cria o banco SQLite
        let mut connection = Connection::open(&db_path)?;

        // Habilita as chaves estrangeiras
        connection.pragma_update(None, "foreign_keys", "ON")?;

        // Tempo máximo de espera por um bloqueio
        connection.busy_timeout(Duration::from_secs(5))?;

        // Executa as migrations
        Self::run_migrations(&mut connection)?;

        Ok(Self {
            connection: Mutex::new(connection),
            path: db_path,
        })
    }

    pub(crate) fn run_migrations(connection: &mut Connection) -> rusqlite::Result<()> {
        // Descobre a versão atual do banco
        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;

        // Primeira migration
        if version < 1 {
            let transaction = connection.transaction()?;

            transaction.execute_batch(include_str!("../../migrations/001_initial.sql"))?;

            // Registra a versão da estrutura
            transaction.pragma_update(None, "user_version", 1)?;

            transaction.commit()?;
        }

        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version < 2 {
            let transaction = connection.transaction()?;
            transaction.execute_batch(include_str!("../../migrations/002_query_indexes.sql"))?;
            transaction.pragma_update(None, "user_version", 2)?;
            transaction.commit()?;
        }

        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version < 3 {
            let transaction = connection.transaction()?;
            transaction.execute_batch(include_str!("../../migrations/003_recent_notes.sql"))?;
            transaction.pragma_update(None, "user_version", 3)?;
            transaction.commit()?;
        }

        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version < 4 {
            let transaction = connection.transaction()?;
            transaction.execute_batch(include_str!("../../migrations/004_tasks.sql"))?;
            transaction.pragma_update(None, "user_version", 4)?;
            transaction.commit()?;
        }

        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version < 5 {
            let transaction = connection.transaction()?;
            transaction.execute_batch(include_str!("../../migrations/005_search_fts.sql"))?;
            transaction.pragma_update(None, "user_version", 5)?;
            transaction.commit()?;
        }

        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version < 6 {
            let transaction = connection.transaction()?;
            transaction.execute_batch(include_str!("../../migrations/006_note_links.sql"))?;
            crate::repositories::note_repository::backfill_title_links(&transaction)?;
            transaction.pragma_update(None, "user_version", 6)?;
            transaction.commit()?;
        }

        Ok(())
    }
}
