---
description: Executa os testes e verificações apropriados ao escopo, usando os scripts reais do projeto.
agent: test-runner
---

Execute validações no OPD-v2.

Escopo solicitado: $ARGUMENTS

Primeiro identifique os arquivos afetados e os testes correspondentes em `tests/` e nos módulos Rust com `#[cfg(test)]`. Se nenhum escopo específico foi informado, execute a suíte completa documentada em `AGENTS.md`, incluindo o teste `task-metrics.test.mjs`, que não está associado a um script npm.

Não altere arquivos para contornar falhas. Informe todos os comandos executados, resultados, falhas, testes não executados e a justificativa. Não use `npm test`, pois esse script não existe.
