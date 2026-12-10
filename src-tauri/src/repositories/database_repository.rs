use rusqlite::Connection;

pub fn status(connection: &Connection) -> rusqlite::Result<(String, i32)> {
    let sqlite_version = connection.query_row("SELECT sqlite_version()", [], |row| row.get(0))?;
    let schema_version = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    Ok((sqlite_version, schema_version))
}
