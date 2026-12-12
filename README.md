# Open Personal Database V2

Aplicação desktop local-first para notas Markdown, pastas, projetos, tags e anexos.
O frontend React acessa o banco apenas por comandos Tauri; o SQLite e os arquivos
anexados são gerenciados pelo backend Rust.

## Executar

Requisitos: Node.js/npm, Rust e as dependências de desenvolvimento do Tauri 2 para
o sistema operacional.

```powershell
npm install
npm run tauri dev
```

Para validar a compilação:

```powershell
npm run build
npm run test:links
Set-Location .\src-tauri
cargo fmt --all
cargo check
cargo test --lib
```

## Organização

- `src/components`: layout, navegação e editor Markdown.
- `src/hooks`: estado e operações de notas, pastas, projetos, tags e busca.
- `src/services`: chamadas tipadas ao Tauri IPC.
- `src-tauri/src/commands`: superfície IPC.
- `src-tauri/src/services`: validação, regras e operações de arquivos.
- `src-tauri/src/repositories`: consultas SQLite.
- `src-tauri/migrations`: esquema versionado do banco.

## Decisões de armazenamento

- O SQLite fica no diretório de dados da aplicação, criado pelo Tauri.
- UUIDs são gerados no backend Rust.
- A migration `001_initial.sql` foi preservada; `002_query_indexes.sql` adiciona
  índices sem alterar o esquema já aplicado.
- Anexos são gravados em `app_data_dir/attachments`; o banco guarda caminhos
  relativos gerados pelo Rust. O frontend não escolhe caminhos de destino.
- Imagens anexadas podem ser inseridas no Markdown usando referências internas
  `attachment:<uuid>`, carregadas pelo comando Rust e sanitizadas antes de exibir.
- Novas ligações entre notas são armazenadas como `[[note:<uuid>]]`; o título é
  resolvido na exibição, então renomeações não quebram essas ligações. A sintaxe
  antiga `[[título]]` continua resolvida por título.
- Backlinks são consultados diretamente no Markdown pelo SQLite, procurando o
  token UUID exato e a sintaxe legada pelo título atual. Essa consulta evita uma
  tabela derivada que precisaria ser sincronizada a cada edição; notas excluídas
  não são retornadas e autorreferências são descartadas.
- As últimas 20 notas abertas ficam em `recent_notes`, com atualização e limite
  gerenciados no backend e remoção em cascata ao excluir a nota. A migration
  `003_recent_notes.sql` adiciona esse armazenamento sem alterar migrations
  anteriores; backups do esquema anterior são migrados durante a validação e
  restauração.
- O preview intercepta cliques: apenas URLs HTTP/HTTPS são abertas pelo opener no
  navegador do sistema; links internos e âncoras são tratados localmente, e
  destinos relativos ou esquemas não permitidos não navegam o WebView.
- Backlinks, busca, recentes e Sidebar passam pelo mesmo fluxo de seleção, que
  salva alterações pendentes antes de trocar de nota. Voltar/avançar percorre o
  histórico de notas mantido pelo estado React, sem alterar o histórico do WebView.
- Backups `.opd` estão disponíveis em Configurações → Backup. A exportação cria
  um ZIP contendo `manifest.json`, uma cópia consistente do SQLite e os arquivos
  da pasta gerenciada de anexos. A importação valida o manifesto, a versão do
  formato, a estrutura SQLite, as referências dos anexos e os limites de
  descompactação (8 GiB no total, 2 GiB por banco e 1 GiB por anexo) antes de
  oferecer a restauração.
- Antes da restauração, a aplicação cria um backup de segurança em
  `app_data_dir/backups`. A restauração troca os anexos em uma área temporária e
  copia o banco validado pela API de backup do SQLite; em caso de falha, tenta
  recuperar banco e anexos anteriores. Os dados atuais não são removidos durante
  a validação.
- Sincronização entre dispositivos ainda não faz parte desta versão.

## Sintaxe Markdown adicional

Blocos expansíveis usam `:::toggle` e são armazenados integralmente no conteúdo
da nota:

```markdown
:::toggle Título do bloco

Conteúdo Markdown, inclusive listas, checklists, tabelas, links e imagens.

:::
```

Blocos podem ser aninhados; cada `:::` fecha o bloco aberto mais interno. Cercas
de código com crases ou tis não são interpretadas como delimitadores. O título
aceita Markdown inline.

Em células de tabelas GFM, checklists usam o marcador no início da célula ou
após uma quebra HTML `<br>`:

```markdown
| Tarefas | Estado |
| --- | --- |
| - [ ] Primeira<br>- [x] Segunda | - [ ] Terceira |
```
