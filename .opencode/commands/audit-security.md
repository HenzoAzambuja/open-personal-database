---
description: Audita a superfície IPC, permissões Tauri, Markdown, SQL, filesystem, anexos e backups.
agent: reviewer
---

Faça uma auditoria de segurança somente leitura no OPD-v2.

Escopo adicional: $ARGUMENTS

Inspecione, conforme aplicável:

- Registro de comandos em `src-tauri/src/lib.rs`, validação de parâmetros IPC e permissões em `src-tauri/capabilities/default.json`.
- CSP e configuração de segurança em `src-tauri/tauri.conf.json`.
- Fronteiras entre frontend, commands, services e repositories; SQL parametrizado e integridade referencial.
- Validação/canonicalização de paths, symlinks, path traversal, diretórios gerenciados e operações de anexos.
- Renderização Markdown com `marked` e DOMPurify; classificação de links internos/externos e bloqueio de esquemas não permitidos.
- Importação/exportação `.opd`: validação de ZIP, manifesto, nomes/paths, quantidade e tamanho das entradas, `integrity_check`, schema aceito, referências de anexos e recuperação em falhas.
- Logs, mensagens de erro, exposição de paths e dados de notas/anexos.
- Testes de segurança/regressão existentes e casos relevantes ausentes.

Não modifique arquivos, permissões, migrations, testes ou dependências. Não conclua que algo é vulnerável sem evidência no código. Classifique cada achado por severidade, cite arquivo/linha, descreva cenário e impacto e recomende correção específica. Registre também as áreas não verificadas.
