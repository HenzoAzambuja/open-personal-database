use crate::database::AppDatabase;

use super::{
    models::BackupInfo,
    validation::{WorkDirectory, data_directory, validate_import_path},
    zip::extract_and_validate,
};

pub fn inspect(db: &AppDatabase, requested_path: &str) -> Result<BackupInfo, String> {
    let archive_path = validate_import_path(requested_path)?;
    let data_dir = data_directory(db)?;
    let work = WorkDirectory::create(&data_dir)?;
    extract_and_validate(&archive_path, work.path())
}
