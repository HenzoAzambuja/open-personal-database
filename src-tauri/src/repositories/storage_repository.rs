use rusqlite::Connection;

pub fn attachment_paths(connection: &Connection) -> rusqlite::Result<Vec<String>> {
    let mut statement = connection.prepare("SELECT file_path FROM attachments")?;
    statement.query_map([], |row| row.get(0))?.collect()
}
