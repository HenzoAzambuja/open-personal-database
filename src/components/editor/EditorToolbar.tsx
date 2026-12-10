import { Bold, Code2, Heading2, Italic, Link, Link2, List, ListOrdered, Quote } from "lucide-react";

interface EditorToolbarProps {
  onInsert: (prefix: string, suffix: string, placeholder: string) => void;
  onCreateNoteLink: () => void;
}

const tools = [
  { label: "Negrito", icon: Bold, prefix: "**", suffix: "**", placeholder: "texto" },
  { label: "Itálico", icon: Italic, prefix: "*", suffix: "*", placeholder: "texto" },
  { label: "Título", icon: Heading2, prefix: "## ", suffix: "", placeholder: "Título" },
  { label: "Link externo", icon: Link, prefix: "[", suffix: "](https://)", placeholder: "texto" },
  { label: "Lista", icon: List, prefix: "- ", suffix: "", placeholder: "Item" },
  { label: "Lista numerada", icon: ListOrdered, prefix: "1. ", suffix: "", placeholder: "Item" },
  { label: "Citação", icon: Quote, prefix: "> ", suffix: "", placeholder: "Citação" },
  { label: "Código", icon: Code2, prefix: "`", suffix: "`", placeholder: "código" },
];

export function EditorToolbar({ onInsert, onCreateNoteLink }: EditorToolbarProps) {
  return (
    <div className="editor-toolbar" aria-label="Formatação Markdown">
      {tools.map(({ label, icon: Icon, prefix, suffix, placeholder }) => (
        <button key={label} title={label} aria-label={label} onClick={() => onInsert(prefix, suffix, placeholder)}>
          <Icon size={16} />
        </button>
      ))}
      <button type="button" title="Criar ligação com outra nota" aria-label="Criar ligação com outra nota" onClick={onCreateNoteLink}>
        <Link2 size={16} />
      </button>
      <span className="toolbar-hint">Markdown</span>
    </div>
  );
}
