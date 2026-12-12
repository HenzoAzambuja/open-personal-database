import { useRef, useState, type FormEvent } from "react";
import {
  Bold,
  ChevronsDownUp,
  Code2,
  Heading1,
  ImagePlus,
  Italic,
  Link,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Table2,
} from "lucide-react";
import type { HeadingLevel } from "../../lib/markdownEditor";

interface EditorToolbarProps {
  onInsert: (prefix: string, suffix: string, placeholder: string) => void;
  headingLevel: HeadingLevel | null;
  onApplyHeading: (level: HeadingLevel) => void;
  onInsertTaskList: () => void;
  onInsertToggle: () => void;
  onInsertTable: (rows: number, columns: number) => void;
  onInsertDivider: () => void;
  onCreateNoteLink: () => void;
  onChooseImage: () => void;
  isUploadingImage: boolean;
}

const formattingTools = [
  { label: "Negrito", icon: Bold, prefix: "**", suffix: "**", placeholder: "texto" },
  { label: "Itálico", icon: Italic, prefix: "*", suffix: "*", placeholder: "texto" },
  { label: "Link externo", icon: Link, prefix: "[", suffix: "](https://)", placeholder: "texto" },
  { label: "Lista", icon: List, prefix: "- ", suffix: "", placeholder: "Item" },
  { label: "Lista numerada", icon: ListOrdered, prefix: "1. ", suffix: "", placeholder: "Item" },
  { label: "Citação", icon: Quote, prefix: "> ", suffix: "", placeholder: "Citação" },
  { label: "Código", icon: Code2, prefix: "`", suffix: "`", placeholder: "código" },
];

export function EditorToolbar({
  onInsert,
  headingLevel,
  onApplyHeading,
  onInsertTaskList,
  onInsertToggle,
  onInsertTable,
  onInsertDivider,
  onCreateNoteLink,
  onChooseImage,
  isUploadingImage,
}: EditorToolbarProps) {
  const [rows, setRows] = useState(2);
  const [columns, setColumns] = useState(2);
  const tableMenuRef = useRef<HTMLDetailsElement>(null);

  const insertTable = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onInsertTable(rows, columns);
    if (tableMenuRef.current) tableMenuRef.current.open = false;
  };

  return (
    <div className="editor-toolbar" role="toolbar" aria-label="Formatação Markdown">
      <div className="toolbar-group" aria-label="Formatação de texto">
        <label className="toolbar-heading-select" title="Nível do título">
          <Heading1 size={16} aria-hidden="true" />
          <select
            aria-label="Nível do título"
            value={headingLevel ?? ""}
            onChange={(event) => {
              const level = Number(event.currentTarget.value);
              if (level === 1 || level === 2 || level === 3) onApplyHeading(level);
            }}
          >
            <option value="">Título</option>
            <option value="1">H1</option>
            <option value="2">H2</option>
            <option value="3">H3</option>
          </select>
        </label>
        {formattingTools.map(({ label, icon: Icon, prefix, suffix, placeholder }) => (
          <button
            type="button"
            key={label}
            title={label}
            aria-label={label}
            onClick={() => onInsert(prefix, suffix, placeholder)}
          >
            <Icon size={16} />
          </button>
        ))}
      </div>

      <span className="toolbar-separator" aria-hidden="true" />

      <div className="toolbar-group" aria-label="Blocos Markdown">
        <button type="button" title="Lista de tarefas" aria-label="Lista de tarefas" onClick={onInsertTaskList}>
          <ListChecks size={16} />
        </button>
        <button type="button" title="Inserir Toggle" aria-label="Inserir Toggle" onClick={onInsertToggle}>
          <ChevronsDownUp size={16} />
        </button>
        <details className="toolbar-dropdown" ref={tableMenuRef}>
          <summary title="Inserir tabela" aria-label="Inserir tabela">
            <Table2 size={16} />
          </summary>
          <form className="toolbar-table-menu" onSubmit={insertTable}>
            <label>
              Linhas
              <input type="number" min={1} max={20} value={rows} onChange={(event) => setRows(Number(event.currentTarget.value))} />
            </label>
            <label>
              Colunas
              <input type="number" min={1} max={12} value={columns} onChange={(event) => setColumns(Number(event.currentTarget.value))} />
            </label>
            <button type="submit">Inserir tabela</button>
          </form>
        </details>
        <button type="button" title="Divisor horizontal" aria-label="Divisor horizontal" onClick={onInsertDivider}>
          <Minus size={16} />
        </button>
      </div>

      <span className="toolbar-separator" aria-hidden="true" />

      <div className="toolbar-group" aria-label="Inserções">
        <button type="button" title="Ligar a outra nota" aria-label="Ligar a outra nota" onClick={onCreateNoteLink}>
          <Link2 size={16} />
        </button>
        <button
          type="button"
          title={isUploadingImage ? "Enviando imagem..." : "Inserir imagem do computador"}
          aria-label="Inserir imagem do computador"
          disabled={isUploadingImage}
          onClick={onChooseImage}
        >
          <ImagePlus size={16} />
        </button>
      </div>
      <span className="toolbar-hint">Markdown</span>
    </div>
  );
}
