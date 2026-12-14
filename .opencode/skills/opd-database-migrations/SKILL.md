---
name: opd-database-migrations
description: Safely design and validate OPD-v2 SQLite migrations while preserving existing user data and backup compatibility.
---

# OPD-v2 Database Migrations

## Mandatory workflow
1. Inspect every relevant migration, the migration runner, schema-version tracking, repositories, models, and tests.
2. Confirm the current schema from source. Do not infer it from old notes.
3. Define affected entities, constraints, indexes, foreign keys, defaults, and data transformations.
4. Prefer additive, backward-conscious changes.
5. Add the next correctly numbered migration using repository conventions. Do not edit released migrations unless explicitly established as safe.
6. Make transformations safe for empty and populated databases.
7. Update Rust models/repositories/services/commands and frontend types/services where affected.
8. Update backup/import/export behavior if schema compatibility requires it.
9. Add tests for fresh creation, upgrade from the prior schema, preservation of existing data, constraints, and failure behavior.

## Project facts to verify
- SQLite location: Tauri `app_data_dir/opd.sqlite3`.
- SQLite access: Rust via `rusqlite` with bundled SQLite.
- Prior project context indicated schema version 7; verify actual migrations and runtime before relying on it.
- Backup `.opd` context indicated `format_version: 1`; verify implementation. Backup format version is not the SQLite schema version.

## Safety
- Never silently delete, reset, or rewrite user data.
- Do not weaken constraints to make tests pass.
- Avoid destructive table recreation unless a verified copy/restore strategy is necessary.
- Keep SQL out of React.
- Treat backup compatibility separately from migration compatibility.

## Completion report
Describe migration version, purpose, data-preservation strategy, affected paths, compatibility implications, and tests actually executed. State untested upgrade paths.
