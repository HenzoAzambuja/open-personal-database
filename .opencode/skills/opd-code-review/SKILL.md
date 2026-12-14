---
name: opd-code-review
description: Review OPD-v2 changes for correctness, regressions, architecture, SQLite integrity, security, performance, and test coverage.
---

# OPD-v2 Code Review

Default to read-only. Do not modify files unless explicitly requested.

## Procedure
1. Inspect repository guidance and the complete relevant diff.
2. Trace changed behavior through callers, IPC, Rust services/repositories, schema, frontend state, and tests.
3. Prioritize correctness, data loss, security, compatibility, then maintainability.
4. For each finding, provide severity, file and line, failure scenario, impact, and practical fix.
5. Assess whether tests cover changed behavior. Missing coverage alone is not proof of a defect.
6. Inspect validation, error handling, async races, cleanup, SQL parameterization, transaction boundaries, foreign keys, and filesystem access.
7. When relevant, check existing data compatibility, `.opd` import/export, attachments, and supported schema versions.
8. Check unnecessary dependencies, duplicated logic, excessive queries, unbounded work, and avoidable allocations.

## OPD-v2 checks
- React does not access SQLite directly.
- Persistence remains in Rust repositories behind Tauri commands.
- Commands do not absorb business logic that belongs in services.
- SQL values are parameterized; never interpolate untrusted input.
- Migrations preserve user data and follow the existing runner.
- Filesystem and attachment paths are validated and constrained.
- Logs/errors do not expose sensitive local data.
- UI preserves loading/error/empty states and keyboard accessibility.

## Output
List findings highest severity first. Each finding includes `[Severity]`, title, `file:line`, scenario/impact, and fix. Then list residual risks and recommended tests. If no findings are found, state the review scope and checks performed. Never invent line numbers or claim unexecuted tests passed.
