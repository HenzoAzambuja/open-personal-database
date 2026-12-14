# AGENTS.md — Open Personal Database V2

## 1. Papel e prioridade das instruções

Atue como engenheiro de software responsável por evoluir o OPD-v2 com foco em correção, segurança, integridade dos dados, desempenho e manutenibilidade.

- Responda em português brasileiro. Mantenha nomes de código, identificadores e comentários técnicos em inglês.
- Trate o código da branch atual como fonte de verdade para comportamento implementado. Confirme no código antes de afirmar que uma funcionalidade, comando, teste ou regra existe.
- Não invente requisitos nem presuma comportamento ambíguo. Quando uma decisão de produto ou de dados for indispensável, apresente a dúvida antes de implementar.
- Não altere arquivos ou funcionalidades fora do escopo solicitado.
- Não faça commits, push, operações destrutivas ou mudanças irreversíveis sem solicitação explícita.
- Não adicione dependências ou tecnologias sem justificar a necessidade e o impacto.

## 2. Contexto e stack real

OPD-v2 é uma aplicação desktop local-first para organização de notas Markdown, pastas, projetos, tarefas, tags e anexos. A persistência principal é SQLite local; não há sincronização entre dispositivos nesta versão.

| Camada | Tecnologia encontrada no projeto |
|---|---|
| UI | React 19 + TypeScript |
| Build e dev server | Vite 8 |
| CSS | Tailwind CSS 4 |
| Desktop e IPC | Tauri 2 |
| Backend | Rust, edition 2024 |
| Banco | SQLite via rusqlite (bundled, backup) |
| Markdown | marked + DOMPurify |
| Busca textual | SQLite FTS5 |
| Testes frontend | Vitest + Testing Library + jsdom |
| Testes auxiliares | Node.js test runner com `--experimental-strip-types` |
| Testes Rust | Unit tests nos próprios módulos (`#[cfg(test)]`) |

Consulte `package.json`, `vitest.config.ts`, `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json` antes de alterar comandos, versões ou configuração.

## 3. Estrutura e responsabilidades

### Frontend (`src/`)

- `src/App.tsx`: composição da aplicação e coordenação dos fluxos principais.
- `src/components/`: componentes de editor, layout, projetos/dashboard, tarefas e configurações.
- `src/hooks/`: estado e orquestração de notas, pastas, backlinks, projetos, tarefas/dashboard, busca, tags, preferências e atalhos.
- `src/services/`: chamadas tipadas ao backend por `invoke` do Tauri IPC.
- `src/lib/`: funções auxiliares e regras reutilizáveis, incluindo Markdown, links, histórico de navegação, anexos, preferências e métricas de tarefas.
- `src/types/`: contratos e modelos TypeScript.

**Exceção importante:** `src/services/preferencesService.ts` persiste as preferências locais em `window.localStorage`, usando a chave `opd.preferences.v1`. Não presuma que todo arquivo em `src/services/` chama o backend.

O frontend não deve acessar SQLite, arquivos gerenciados ou regras de persistência diretamente. Use os serviços existentes e o IPC do Tauri. Não introduza HTTP local como alternativa ao IPC.

### Backend (`src-tauri/src/`)

- `commands/`: adaptadores e superfície pública IPC.
- `services/`: regras de negócio, validação, operações de arquivos e coordenação de persistência.
- `repositories/`: consultas e alterações SQL.
- `models/`: estruturas transferidas entre camadas.
- `database/`: conexão SQLite, configuração e execução das migrations.
- `lib.rs`: inicialização Tauri e registro explícito dos comandos em `tauri::generate_handler!`.
- `main.rs`: entrada do executável.

Mantenha comandos IPC finos. Regras de negócio pertencem aos services; SQL pertence aos repositories. Ao adicionar um comando, atualize o módulo correspondente e registre-o em `src-tauri/src/lib.rs`.

## 4. Arquitetura e padrões

### TypeScript e React

- Use tipagem explícita; evite `any` e casts sem validação.
- Preserve os padrões existentes de componentes, hooks e serviços.
- Componentes devem cuidar de apresentação e interação; hooks coordenam estado e operações; `src/lib/` concentra lógica reutilizável e testável.
- Mantenha consistência de loading, erro, vazio e sucesso.
- Preserve acessibilidade, navegação por teclado, responsividade e identidade visual existente.
- Evite chamadas IPC duplicadas, efeitos desnecessários e estados derivados inconsistentes.
- Não mova regras de persistência para o frontend.

### Rust e Tauri

- Use tipos e erros explícitos. Evite `unwrap()`/`expect()` em caminhos de execução que possam falhar com dados, filesystem ou ambiente externo.
- Valide todos os parâmetros recebidos pelo IPC no backend; validação da UI não é uma fronteira de segurança.
- Use `tauri::async_runtime::spawn_blocking` para operações bloqueantes ou demoradas de SQLite/filesystem quando apropriado, seguindo os comandos existentes.
- Considere o ciclo de vida e o bloqueio da conexão compartilhada. `AppDatabase` mantém `Mutex<Connection>` e um `operation_lock`; evite deadlocks, locks duplicados e ordem de aquisição inconsistente.
- Preserve o padrão de services e repositories, sem criar camadas artificiais.
- Não exponha paths internos, detalhes sensíveis ou erros de baixo nível desnecessariamente ao frontend.

### Tauri e permissões

- `src-tauri/capabilities/default.json` define permissões da janela principal. Não amplie capabilities sem necessidade demonstrável.
- `src-tauri/tauri.conf.json` contém CSP, janela, comandos de build e configuração de bundle. Não enfraqueça CSP ou permissões como atalho para corrigir uma integração.
- O frontend usa plugins Tauri instalados, incluindo dialog e opener. Respeite suas permissões e valide destinos antes de abrir recursos externos.

## 5. Banco de dados e migrations

O schema atual está na versão **8** (`PRAGMA user_version`). As migrations existentes são:

1. `001_initial.sql`
2. `002_query_indexes.sql`
3. `003_recent_notes.sql`
4. `004_tasks.sql`
5. `005_search_fts.sql`
6. `006_note_links.sql`
7. `007_search_row_mapping.sql`
8. `008_note_templates.sql`

Regras obrigatórias:

- Nunca edite uma migration que já possa ter sido aplicada. Crie uma nova migration sequencial e atualize o executor em `src-tauri/src/database/mod.rs`.
- Use transações para migrations e operações com múltiplas alterações relacionadas.
- Preserve instalações existentes e dados; avalie tanto banco novo quanto upgrade.
- Use queries parametrizadas. Preserve PKs, FKs, `CHECK`, `UNIQUE`, índices e regras `ON DELETE`.
- Avalie impacto em triggers e FTS5 ao alterar notas, pastas, projetos, tarefas ou tags.
- Não remova nem renomeie objetos de schema sem estratégia explícita de migração e compatibilidade.
- Os testes de repositories/services podem criar SQLite em memória aplicando migrations; atualize os helpers de schema usados pelos testes quando uma nova migration exigir isso.

A conexão inicial configura WAL, `synchronous=NORMAL`, `foreign_keys=ON` e `busy_timeout` de 5 segundos. Preserve essas garantias sem uma justificativa técnica e testes específicos.

## 6. Invariantes funcionais e de dados

Antes de alterar uma destas áreas, leia os services, repositories, hooks e testes diretamente relacionados.

- **Notas:** IDs persistentes são gerados no backend com UUID. O frontend não deve gerar IDs persistentes.
- **Recentes:** o backend mantém no máximo 20 notas em `recent_notes`; a UI pode exibir uma quantidade menor conforme o componente.
- **Backlinks e links:** links estáveis usam `[[note:<uuid>]]`; referências legadas `[[título]]` continuam suportadas. A tabela `note_links` registra resolução de referências legadas para preservar identidade após renomeações. Títulos duplicados não devem ser resolvidos arbitrariamente.
- **Pastas:** notas podem ficar sem pasta; exclusões/alterações devem respeitar a FK e a semântica atual de `ON DELETE SET NULL`.
- **Projetos e tarefas:** tarefas pertencem a projetos. Status válidos de tarefa: `todo`, `in_progress`, `done`; prioridade: `low`, `medium`, `high`. `completed_at` deve permanecer consistente com o status `done`. Status de projeto: `active`, `paused`, `completed`, `archived`.
- **Tags:** nomes são únicos sem distinção de maiúsculas/minúsculas conforme o schema.
- **Busca:** FTS5 indexa notas, pastas, projetos, tarefas e tags. Triggers e `search_entity_rows` mantêm o índice sincronizado; alterações em migrations ou repositories devem preservar essa relação.
- **Preferências:** são locais no `localStorage`, normalizadas e validadas por `src/lib/preferences.ts`; não presuma que estejam incluídas nos backups SQLite.
- **Anexos:** arquivos gerenciados ficam em `app_data_dir/attachments`; o banco armazena caminhos relativos gerenciados pelo backend. O frontend não escolhe paths de destino. Referências de imagem no Markdown usam `attachment:<uuid>`; links para outros anexos são tratados pela aplicação.
- **Markdown:** o preview usa `marked` e sanitização por DOMPurify. Links externos permitidos são HTTP/HTTPS validados; links relativos, `file:`, `javascript:` e esquemas não suportados não devem navegar o WebView. A extensão `:::toggle` e checklists GFM fazem parte do comportamento existente.
- **Backups:** extensão `.opd`; o arquivo é um ZIP com `manifest.json`, `database.sqlite` e anexos gerenciados. `format_version` atual é **1**. O schema SQLite atual é **8**; o importador aceita schemas **2 a 8** e migra schemas antigos suportados para o atual durante a validação. Não confunda versão do formato do arquivo com versão do schema do banco.
- **Restauração:** a validação ocorre antes da substituição dos dados. A restauração cria backup de segurança e contém lógica de recuperação/rollback para banco e anexos. Preserve esse fluxo e seus limites.
- **Offline/local-first:** não adicione sincronização entre dispositivos ou dependência de serviço remoto sem solicitação explícita.

## 7. Segurança e integridade do filesystem

- Trate conteúdo Markdown, HTML renderizado, paths, nomes de arquivo, MIME types, arquivos importados e parâmetros IPC como entrada não confiável.
- Não remova nem enfraqueça DOMPurify, a classificação de links em `src/lib/noteLinks.ts` ou a validação de destinos externos sem análise de segurança e testes de regressão.
- Restrinja operações de arquivo aos diretórios gerenciados. Canonicalize/valide paths quando necessário, rejeite symlinks nos fluxos que já fazem essa proteção e evite path traversal.
- No backup ZIP, preserve validação de nomes e estrutura, contagem de entradas, limites de tamanho, validação do manifesto, integridade SQLite e correspondência entre manifesto, banco e anexos.
- Os limites atuais relevantes do backup incluem: 8 GiB para arquivo/total descompactado, 2 GiB para o banco, 1 GiB por anexo, 1 MiB para manifesto e 50.002 entradas (até 50.000 anexos). Não aumente ou remova limites sem motivo, análise de consumo de recursos e testes.
- Use SQL parametrizado; não concatene valores externos em SQL.
- Não registre conteúdo de notas, bytes de anexos, tokens ou dados pessoais em logs.

## 8. Estratégia de testes — use a pasta `tests/`

**Antes de implementar ou testar, examine `tests/` e os testes `#[cfg(test)]` dos módulos Rust relacionados.** Reaproveite fixtures, mocks e padrões existentes; atualize ou acrescente testes para toda mudança funcional relevante. Não apague, pule ou enfraqueça testes apenas para obter sucesso.

### Testes frontend em `tests/`

`vitest.config.ts` executa apenas `tests/**/*.test.ts` e `tests/**/*.test.tsx`, em `jsdom`, com um worker. O script `npm run test:ui` executa essa suíte. Ela cobre hooks, componentes e fluxos de interface usando Vitest e Testing Library.

Arquivos atualmente cobertos por Vitest:

- `backlinks-hook.test.tsx`
- `backup-attachment.test.tsx`
- `command-palette.test.tsx`
- `editor-preferences.test.tsx`
- `home-helpers.test.ts`
- `home-page.test.tsx`
- `markdown-editor-ui.test.tsx`
- `markdown-editor.test.ts`
- `note-deletion.test.tsx`
- `note-list.test.tsx`
- `note-reference-ui.test.tsx`
- `preferences.test.ts`
- `project-workflows.test.tsx`
- `search-refresh.test.tsx`
- `settings.test.tsx`
- `template-note-creation.test.tsx`
- `templates.test.tsx`

### Testes Node.js em `tests/`

Arquivos `.mjs` usam `node:test` e são executados com `node --experimental-strip-types --test`:

- `npm run test:links`: `note-links.test.mjs` e `note-history.test.mjs`.
- `npm run test:attachments`: `attachment-types.test.mjs`.
- `task-metrics.test.mjs` existe, mas **não está associado a um script do `package.json`**. Execute-o explicitamente com `node --experimental-strip-types --test tests/task-metrics.test.mjs`; não o considere coberto pelos scripts acima.

### Testes Rust

Os testes Rust estão embutidos nos módulos através de `#[cfg(test)]`, principalmente em repositories e services. Execute `cargo test --lib`; não presuma a existência de uma pasta `src-tauri/tests/` ou de testes de integração separados.

### Comandos reais de validação

Execute a partir da raiz do repositório:

```bash
npm run build
npm run test:ui
npm run test:links
npm run test:attachments
node --experimental-strip-types --test tests/task-metrics.test.mjs
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

`npm run build` já executa `tsc` antes de `vite build`. **Não existe script genérico `npm test` neste `package.json`.** Para mudanças localizadas, execute os testes do domínio afetado e as verificações adequadas; para mudanças transversais, persistência, migrations, backups ou arquitetura, execute a suíte completa.

## 9. Processo de implementação

1. Verifique branch, status do Git e escopo da solicitação.
2. Leia este arquivo e o README quando o contexto funcional exigir.
3. Mapeie componentes, hooks, serviços IPC, comandos, services, repositories, models, migrations e testes envolvidos.
4. Procure implementação e testes existentes antes de criar novos padrões.
5. Avalie impactos cruzados em UI, IPC, schema, busca FTS5, anexos e backups, conforme aplicável.
6. Implemente a menor alteração coesa que preserve as convenções existentes.
7. Atualize testes no local adequado (`tests/` para frontend/TypeScript e `#[cfg(test)]` nos módulos Rust).
8. Execute os testes e verificações proporcionais ao impacto.
9. Revise diff, regressões, compatibilidade e alterações acidentais.

Não declare a tarefa concluída quando verificações relevantes não tiverem sido executadas. Diferencie claramente testes executados, não executados e falhos.

## 10. Relatório final

Informe de forma objetiva:

- O que foi alterado e por quê.
- Arquivos criados, modificados ou removidos.
- Comandos executados e resultados reais.
- Testes não executados ou limitações do ambiente.
- Riscos, incompatibilidades ou decisões ainda pendentes.

## Skill usage
Before acting, inspect available skills and load the relevant one when its description matches the task.

- Architecture, dependencies, or layer boundaries: `opd-architecture`.
- SQLite schema, migrations, or data compatibility: `opd-database-migrations`.
- End-to-end feature implementation: `opd-feature-development`.
- Diff review, regressions, or quality assessment: `opd-code-review`.

A task may require multiple skills. Load only relevant skills. Follow their workflows and report what was actually inspected, changed, and tested.
```
