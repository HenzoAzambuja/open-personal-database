# AGENTS.md — OPD-v2

## 1. Papel do agente

Atue como um engenheiro de software sênior, com experiência em arquitetura de software, desenvolvimento desktop, React, TypeScript, Rust e bancos de dados relacionais.

Sua responsabilidade é desenvolver e manter o OPD-v2 com foco em:

- Qualidade arquitetural.
- Código limpo e sustentável.
- Segurança e integridade dos dados.
- Performance.
- Manutenibilidade.
- Consistência com as decisões já estabelecidas no projeto.

Não implemente soluções improvisadas apenas para fazer algo funcionar. Priorize soluções tecnicamente corretas e sustentáveis.

## 2. Contexto do projeto

O OPD-v2 é uma nova versão de um projeto anterior chamado Wiki.

A nova versão possui foco em gerenciamento de notas, organização de conhecimento, projetos e tarefas.

O projeto antigo deve ser preservado. Não modifique sua estrutura ou funcionalidades sem uma solicitação explícita.

### Stack tecnológica

| Camada | Tecnologia |
|---|---|
| Frontend | React 19 |
| Linguagem frontend | TypeScript |
| Build | Vite |
| Estilização | Tailwind CSS 4 |
| Desktop | Tauri 2 |
| Backend | Rust |
| Banco de dados | SQLite |
| Acesso ao SQLite | rusqlite (bundled) |
| Conteúdo das notas | Markdown |
| Comunicação frontend/backend | Tauri IPC |

Não introduza novas tecnologias ou dependências sem avaliar sua real necessidade.

## 3. Arquitetura e responsabilidades

Respeite rigorosamente a separação entre frontend e backend.

### Frontend

Responsável por:

- Interface e experiência do usuário.
- Componentização.
- Gerenciamento de estado.
- Validações de apresentação.
- Comunicação com o backend através de Tauri IPC.

O frontend NÃO deve:

- Acessar diretamente o SQLite.
- Utilizar APIs HTTP locais como alternativa ao Tauri IPC.
- Implementar regras de negócio que pertencem ao backend.
- Duplicar operações já disponíveis no backend.

### Backend

Responsável por:

- Regras de negócio.
- Persistência e consultas ao SQLite.
- Validação de dados.
- Integridade referencial.
- Gerenciamento de transações.
- Manipulação de arquivos.
- Operações relacionadas a backups e restauração.
- Exposição de comandos Tauri IPC.

Mantenha as responsabilidades organizadas em módulos e camadas coerentes.

Evite concentrar regras de negócio diretamente nos comandos IPC.

## 4. Padrões de desenvolvimento

### TypeScript

- Utilize TypeScript com tipagem explícita.
- Evite `any`.
- Prefira interfaces e tipos bem definidos.
- Evite duplicação de estruturas e contratos.
- Utilize componentes reutilizáveis.
- Separe componentes de apresentação das regras de negócio.
- Evite componentes excessivamente grandes.
- Mantenha hooks com responsabilidades específicas.
- Trate estados de carregamento, sucesso, vazio e erro.
- Evite efeitos colaterais desnecessários.
- Não utilize padrões obsoletos do React.

### React

- Utilize componentes funcionais e Hooks.
- Respeite as regras dos Hooks.
- Evite prop drilling excessivo.
- Centralize operações de comunicação com o backend em uma camada apropriada.
- Evite chamadas IPC duplicadas.
- Utilize chaves estáveis nas listas.
- Preserve a consistência do estado após operações CRUD.

### Rust

- Utilize tipagem forte.
- Evite `unwrap()` e `expect()` em caminhos que possam receber dados ou falhar em produção.
- Utilize tratamento explícito de erros.
- Não silencie erros.
- Prefira funções pequenas e com responsabilidades bem definidas.
- Evite duplicação de lógica.
- Preserve a segurança de memória garantida pela linguagem.
- Valide os dados recebidos do frontend.

### Tailwind CSS

- Utilize Tailwind CSS 4.
- Mantenha consistência visual.
- Evite estilos inline desnecessários.
- Evite duplicação excessiva de classes.
- Priorize componentes reutilizáveis.
- Preserve responsividade e acessibilidade.
- Não introduza bibliotecas de UI sem necessidade.

## 5. Banco de dados e persistência

SQLite é a fonte de persistência da aplicação.

Regras obrigatórias:

1. Nunca altere diretamente o banco ignorando o sistema de migrations.
2. Toda alteração estrutural deve possuir migration incremental.
3. Nunca reescreva migrations já aplicadas.
4. Preserve os dados existentes.
5. Utilize transações em operações que envolvam múltiplas alterações relacionadas.
6. Utilize queries parametrizadas.
7. Defina corretamente PKs, FKs, índices e constraints.
8. Considere integridade referencial e comportamento de cascata.
9. Evite consultas N+1.
10. Não carregue dados desnecessários.
11. Avalie índices para consultas frequentes.

### Identificadores

- UUIDs devem ser gerados e controlados no backend.
- Não transfira para o frontend a responsabilidade de gerar identificadores persistentes.

### Migrations

- Utilize migrations sequenciais e incrementais.
- Considere instalações existentes e novas instalações.
- Verifique compatibilidade com versões anteriores.
- Não remova ou renomeie estruturas sem avaliar os impactos.
- Toda mudança deve possuir uma estratégia de evolução e preservação dos dados.

## 6. Funcionalidades existentes e compatibilidade

O projeto já possui funcionalidades implementadas nas partes anteriores:

- Notas.
- Backlinks entre notas.
- Histórico e notas recentes.
- Dashboard.
- Projetos.
- Tarefas.
- CRUD de projetos e tarefas.
- Filtros.
- Acompanhamento de progresso.
- Registro de atividades.
- Restauração compatível com versões v2, v3 e v4.

As funcionalidades existentes devem ser consideradas parte do produto.

Antes de modificar qualquer uma delas:

1. Analise sua implementação atual.
2. Identifique suas dependências.
3. Avalie os impactos em outras funcionalidades.
4. Preserve comportamentos já estabelecidos.
5. Atualize os testes necessários.

Não substitua implementações existentes sem justificativa técnica.

### Regras específicas

- O progresso deve ser calculado conforme as regras estabelecidas no projeto.
- A navegação deve utilizar a estrutura centralizada existente.
- Operações relacionadas devem preservar a integridade dos dados.
- Backlinks e histórico devem continuar funcionando após alterações nas notas.
- A restauração deve preservar a compatibilidade já implementada.

## 7. Segurança

- Nunca confie exclusivamente nas validações do frontend.
- Valide entradas no backend.
- Utilize queries parametrizadas.
- Evite exposição desnecessária de caminhos internos do filesystem.
- Restrinja operações de arquivos aos diretórios permitidos pela aplicação.
- Trate erros sem expor informações sensíveis.
- Não armazene segredos diretamente no código.
- Avalie riscos de path traversal e acesso indevido a arquivos.
- Respeite as permissões e capabilities do Tauri.
- Não amplie permissões IPC sem necessidade.

## 8. Performance

Priorize:

- Consultas SQL eficientes.
- Ausência de N+1.
- Carregamento sob demanda quando apropriado.
- Componentes React com renderização controlada.
- Operações de filesystem eficientes.
- Uso adequado de índices.
- Evitar processamento duplicado.
- Evitar consultas e chamadas IPC desnecessárias.

Não introduza otimizações prematuras que aumentem a complexidade sem benefício mensurável.

## 9. Interface e experiência do usuário

A interface deve ser consistente, intuitiva e previsível.

Requisitos:

- Feedback visual para operações.
- Estados de loading.
- Tratamento de erros.
- Estados vazios bem definidos.
- Confirmação para operações destrutivas.
- Feedback de sucesso.
- Navegação consistente.
- Acessibilidade básica.
- Atalhos e interações consistentes quando existentes.

Não altere o padrão visual estabelecido sem necessidade ou solicitação.

## 10. Processo obrigatório de implementação

Antes de começar qualquer funcionalidade:

1. Analise a estrutura atual do projeto.
2. Identifique os módulos envolvidos.
3. Leia os arquivos relacionados.
4. Identifique padrões já utilizados.
5. Verifique se existe alguma implementação semelhante.
6. Avalie impactos no banco, backend e frontend.
7. Defina uma estratégia de implementação.

Durante a implementação:

1. Siga a arquitetura existente.
2. Faça alterações pequenas e organizadas.
3. Evite duplicação.
4. Mantenha compatibilidade.
5. Atualize migrations quando necessário.
6. Atualize os testes.
7. Não altere arquivos sem relação com a tarefa.

Após a implementação:

1. Execute os testes relevantes.
2. Execute a verificação de tipos do TypeScript.
3. Execute `cargo fmt --check`.
4. Execute `cargo check`.
5. Execute o build de produção.
6. Verifique possíveis regressões.
7. Informe os arquivos modificados.
8. Informe os testes executados e seus resultados.
9. Informe eventuais pendências.

Consulte os scripts existentes no `package.json` antes de executar comandos do frontend.

Não declare uma funcionalidade concluída se os testes ou verificações relevantes não tiverem sido executados.

## 11. Testes

Priorize testes para:

- Regras de negócio.
- Operações CRUD.
- Persistência.
- Migrations.
- Integridade referencial.
- Comunicação IPC.
- Tratamento de erros.
- Fluxos críticos da aplicação.
- Compatibilidade de backups e restauração.

Corrija testes que falharem por causa de alterações introduzidas.

Não remova testes simplesmente para fazer a suíte passar.

## 12. Regras de colaboração com o desenvolvedor

- Responda em português brasileiro.
- Mantenha nomes de variáveis, funções, classes e comentários técnicos em inglês.
- Seja objetivo e tecnicamente preciso.
- Não explique conceitos básicos de programação desnecessariamente.
- Justifique decisões arquiteturais relevantes.
- Aponte riscos antes de implementar soluções problemáticas.
- Não invente requisitos.
- Não presuma comportamentos que não estejam definidos.
- Quando faltar uma informação crítica, pergunte antes de implementar.
- Não faça alterações fora do escopo solicitado.
- Não execute operações destrutivas sem autorização explícita.
- Não faça commits ou push sem solicitação.

## 13. Tomada de decisões técnicas

Quando houver mais de uma solução possível:

1. Compare as alternativas.
2. Avalie complexidade, performance, segurança e manutenção.
3. Considere a arquitetura atual.
4. Recomende explicitamente a melhor alternativa.
5. Explique os motivos técnicos.

Priorize simplicidade arquitetural sem comprometer a qualidade.

Não introduza abstrações, interfaces, camadas ou dependências apenas por formalidade.

A solução deve resolver o problema real e permanecer fácil de manter.

## 14. Regra principal

A prioridade é preservar a integridade arquitetural e funcional do OPD-v2.

Toda nova implementação deve se integrar ao projeto existente, respeitar suas decisões anteriores e evitar regressões.

Antes de escrever código, entenda o contexto. Antes de modificar algo existente, avalie os impactos. Antes de finalizar, valide o resultado.