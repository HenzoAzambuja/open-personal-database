CREATE TABLE note_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    icon TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_note_templates_builtin_name
    ON note_templates(is_builtin, name COLLATE NOCASE);

INSERT INTO note_templates (id, name, description, category, icon, content, is_builtin) VALUES
('builtin:annotation', 'Anotação', 'Registro livre de informações.', 'Pessoal', 'FileText', '# Nova anotação\n\n## Contexto\n\n## Informações\n\n## Observações', 1),
('builtin:study', 'Estudo', 'Organização de conteúdos de estudo.', 'Estudo', 'GraduationCap', '# Título do estudo\n\n## Objetivo\n\n## Conteúdo\n\n## Conceitos importantes\n\n## Exemplos\n\n## Dúvidas\n\n## Resumo', 1),
('builtin:meeting', 'Reunião', 'Registro de participantes, pautas e decisões.', 'Trabalho', 'Users', '# Reunião\n\n**Data:**\n**Participantes:**\n**Projeto:**\n\n## Pauta\n\n## Discussões\n\n## Decisões\n\n## Próximas ações\n- [ ] ', 1),
('builtin:project', 'Projeto', 'Planejamento e acompanhamento de projetos.', 'Trabalho', 'FolderKanban', '# Nome do projeto\n\n## Objetivo\n\n## Escopo\n\n## Requisitos\n\n## Planejamento\n\n## Decisões técnicas\n\n## Próximas etapas\n- [ ] ', 1),
('builtin:journal', 'Diário', 'Registro diário.', 'Pessoal', 'BookOpen', '# Diário\n\n## Acontecimentos\n\n## Aprendizados\n\n## Observações\n\n## Próximos passos', 1),
('builtin:research', 'Pesquisa', 'Organização de pesquisas e referências.', 'Estudo', 'FlaskConical', '# Título da pesquisa\n\n## Pergunta principal\n\n## Contexto\n\n## Fontes\n\n## Evidências\n\n## Análise\n\n## Conclusões\n\n## Referências', 1);

UPDATE note_templates
SET content = replace(content, char(92) || 'n', char(10));
