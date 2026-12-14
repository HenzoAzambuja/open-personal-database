---
name: opd-feature-development
description: Implement complete OPD-v2 vertical slices across React, Tauri IPC, Rust, SQLite, and tests without breaking existing behavior.
---

# OPD-v2 Feature Development

## Workflow
1. Inspect `AGENTS.md`, relevant agents, source files, tests, and existing UI patterns.
2. Ask a concise clarification only if a missing requirement blocks safe implementation.
3. Map dependencies and the complete data flow before editing.
4. Identify affected components/hooks, TypeScript types/services, Tauri command registration, Rust commands/services/repositories/models, migrations, and related integrations such as search, attachments, tasks, tags, projects, folders, and backups.
5. Implement the smallest complete vertical slice. Reuse existing abstractions.
6. Validate input in the frontend and backend; backend validation is authoritative.
7. Handle loading, empty, success, and error states. Preserve keyboard accessibility.
8. Add/update behavior, edge-case, and regression tests.
9. Run targeted checks, then broader relevant checks. Inspect the final diff for unrelated changes.

## Project constraints
- Tauri 2, React, TypeScript, Vite, Tailwind CSS 4, Rust edition 2024, SQLite, rusqlite bundled.
- Database: `app_data_dir/opd.sqlite3`.
- All database access belongs in Rust repositories, reached through Tauri commands.
- Use versioned migrations and preserve existing data.
- Keep identifiers and comments in English.
- Do not remove existing features, modify the legacy project, or introduce dependencies without justification.
- Verify actual file paths and APIs; never invent implementation details.

## Completion report
State behavior delivered, affected layers, migration/compatibility implications, checks actually run and results, and known limitations.
