use crate::{
    database::AppDatabase,
    models::note_template::{NoteTemplate, NoteTemplateInput},
    repositories::note_template_repository,
};
use uuid::Uuid;

const MAX_NAME_LENGTH: usize = 120;
const MAX_DESCRIPTION_LENGTH: usize = 500;
const MAX_CATEGORY_LENGTH: usize = 80;
const MAX_ICON_LENGTH: usize = 64;
const MAX_CONTENT_LENGTH: usize = 2 * 1024 * 1024;
const BUILTIN_IDS: [&str; 6] = [
    "builtin:annotation",
    "builtin:study",
    "builtin:meeting",
    "builtin:project",
    "builtin:journal",
    "builtin:research",
];

fn validate_id(id: &str) -> Result<(), String> {
    if BUILTIN_IDS.contains(&id) || Uuid::parse_str(id).is_ok() {
        return Ok(());
    }
    Err("O identificador do template é inválido.".into())
}

fn validate(input: NoteTemplateInput) -> Result<NoteTemplateInput, String> {
    let name = input.name.trim();
    let category = input.category.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_LENGTH {
        return Err("O nome do template deve conter entre 1 e 120 caracteres.".into());
    }
    if category.is_empty() || category.chars().count() > MAX_CATEGORY_LENGTH {
        return Err("A categoria do template deve conter entre 1 e 80 caracteres.".into());
    }
    if input.description.chars().count() > MAX_DESCRIPTION_LENGTH
        || input.icon.chars().count() > MAX_ICON_LENGTH
        || input.content.len() > MAX_CONTENT_LENGTH
    {
        return Err("Os dados do template excedem os limites permitidos.".into());
    }
    Ok(NoteTemplateInput {
        name: name.to_string(),
        description: input.description.trim().to_string(),
        category: category.to_string(),
        icon: input.icon.trim().to_string(),
        content: input.content,
    })
}

pub fn list(db: &AppDatabase) -> Result<Vec<NoteTemplate>, String> {
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_template_repository::list(&connection)
        .map_err(|error| format!("Falha ao listar templates: {error}"))
}

pub fn create(db: &AppDatabase, input: NoteTemplateInput) -> Result<NoteTemplate, String> {
    let input = validate(input)?;
    let id = Uuid::new_v4().to_string();
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    note_template_repository::create(
        &connection,
        &id,
        &input.name,
        &input.description,
        &input.category,
        &input.icon,
        &input.content,
    )
    .map_err(|error| format!("Falha ao criar template: {error}"))?;
    note_template_repository::get(&connection, &id)
        .map_err(|error| format!("Falha ao carregar template criado: {error}"))?
        .ok_or_else(|| "O template foi criado, mas não pôde ser carregado.".into())
}

pub fn update(
    db: &AppDatabase,
    id: &str,
    input: NoteTemplateInput,
) -> Result<NoteTemplate, String> {
    validate_id(id)?;
    let input = validate(input)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    if note_template_repository::get(&connection, id)
        .map_err(|error| error.to_string())?
        .is_none()
    {
        return Err("O template solicitado não existe.".into());
    }
    if !note_template_repository::update(
        &connection,
        id,
        &input.name,
        &input.description,
        &input.category,
        &input.icon,
        &input.content,
    )
    .map_err(|error| format!("Falha ao atualizar template: {error}"))?
    {
        return Err("Templates nativos não podem ser alterados.".into());
    }
    note_template_repository::get(&connection, id)
        .map_err(|error| format!("Falha ao carregar template atualizado: {error}"))?
        .ok_or_else(|| "O template atualizado não pôde ser carregado.".into())
}

pub fn delete(db: &AppDatabase, id: &str) -> Result<(), String> {
    validate_id(id)?;
    let connection = db.connection.lock().map_err(|error| error.to_string())?;
    let template = note_template_repository::get(&connection, id)
        .map_err(|error| format!("Falha ao localizar template: {error}"))?
        .ok_or_else(|| "O template solicitado não existe.".to_string())?;
    if template.is_builtin {
        return Err("Templates nativos não podem ser excluídos.".into());
    }
    if !note_template_repository::delete(&connection, id)
        .map_err(|error| format!("Falha ao excluir template: {error}"))?
    {
        return Err("O template solicitado não existe.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::Mutex};

    use rusqlite::Connection;

    use super::{create, delete, list, update};
    use crate::{database::AppDatabase, models::note_template::NoteTemplateInput};

    fn test_database() -> AppDatabase {
        let mut connection = Connection::open_in_memory().expect("open test database");
        AppDatabase::run_migrations(&mut connection).expect("apply migrations");
        AppDatabase {
            connection: Mutex::new(connection),
            operation_lock: Mutex::new(()),
            path: PathBuf::new(),
        }
    }

    fn input(name: &str, content: &str) -> NoteTemplateInput {
        NoteTemplateInput {
            name: name.into(),
            description: "Descrição".into(),
            category: "Estudo".into(),
            icon: "FileText".into(),
            content: content.into(),
        }
    }

    #[test]
    fn migration_seeds_native_templates_and_native_records_are_protected() {
        let db = test_database();
        let templates = list(&db).expect("list templates");
        assert_eq!(templates.len(), 6);
        let study = templates
            .iter()
            .find(|item| item.id == "builtin:study")
            .expect("study template");
        assert!(study.is_builtin);
        assert!(study.content.contains('\n'));
        assert!(update(&db, &study.id, input("Changed", "changed")).is_err());
        assert!(delete(&db, &study.id).is_err());
        assert_eq!(list(&db).expect("templates remain").len(), 6);
    }

    #[test]
    fn custom_templates_can_be_created_updated_and_deleted() {
        let db = test_database();
        let created = create(&db, input("Custom", "# Original")).expect("create custom");
        assert!(!created.is_builtin);
        let updated =
            update(&db, &created.id, input("Updated", "# Changed")).expect("update custom");
        assert_eq!(updated.name, "Updated");
        assert_eq!(updated.content, "# Changed");
        delete(&db, &created.id).expect("delete custom");
        assert!(
            list(&db)
                .expect("list remaining")
                .iter()
                .all(|item| item.id != created.id)
        );
    }

    #[test]
    fn custom_template_input_is_validated() {
        let db = test_database();
        assert!(create(&db, input("  ", "content")).is_err());
        assert!(
            create(
                &db,
                input("Valid", "x".repeat(2 * 1024 * 1024 + 1).as_str())
            )
            .is_err()
        );
        assert!(update(&db, "../../invalid", input("Valid", "content")).is_err());
        assert!(delete(&db, "../../invalid").is_err());
    }
}
