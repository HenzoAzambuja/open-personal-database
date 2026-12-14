---
name: opd-architecture
description: Apply and protect OPD-v2 architecture across React, Tauri IPC, Rust, and SQLite. Use for dependency tracing, design decisions, and layer-boundary changes.
---

# OPD-v2 Architecture

## Workflow
1. Inspect the current `AGENTS.md`, configuration, source files, and tests. The repository is the source of truth.
2. Trace the full path before editing: React component/hook -> frontend service -> Tauri command -> Rust service -> repository -> SQLite.
3. Preserve responsibilities:
   - React: presentation, interaction, client state, frontend validation.
   - Frontend services: typed IPC calls and frontend error mapping.
   - Rust commands: IPC boundary, argument validation, response mapping.
   - Rust services: business rules and orchestration.
   - Rust repositories: SQL and persistence.
   - Rust models: domain and persistence structures.
4. React must never access SQLite or execute SQL directly.
5. Use Tauri commands for IPC. Do not introduce another transport without approval.
6. Keep SQLite at `app_data_dir/opd.sqlite3`.
7. Preserve the existing preferences persistence mechanism unless explicitly asked to change it.
8. Reuse existing types, hooks, services, errors, and UI patterns. Avoid duplicate paths.

## Constraints
- Stack: Tauri 2, React, TypeScript, Vite, Tailwind CSS 4, Rust edition 2024, rusqlite with bundled SQLite.
- Preserve existing functionality and compatibility. Do not modify the legacy project.
- Do not invent files, functions, tables, or APIs; verify them.
- Do not add dependencies or change architecture without justification.
- Map affected commands, services, repositories, models, frontend code, migrations, backups, and tests before changing code.

## Validation
Run relevant tests and checks. Report only commands actually executed and their results. Distinguish implemented, tested, and unverified behavior.
