import { FileText, Heart, Trash2 } from "lucide-react";
import type { Note } from "../../types/models";

interface NoteListItemProps {
  note: Note;
  selected: boolean;
  onSelect: (id: string) => void;
  onDelete: (note: Note) => void;
  variant?: "tree" | "root" | "recent" | "collection";
}

export function NoteListItem({ note, selected, onSelect, onDelete, variant = "tree" }: NoteListItemProps) {
  const title = note.title || "Sem título";

  return (
    <div className={`note-row-container ${selected ? "note-active" : ""} note-row-${variant}`}>
      <button
        className={`note-row ${selected ? "note-active" : ""}`}
        title={title}
        aria-label={`Abrir nota ${title}`}
        onClick={() => onSelect(note.id)}
      >
        {variant === "recent" ? <FileText size={14} aria-hidden="true" /> : <span className="note-row-marker" />}
        <span className="note-row-title">{title}</span>
        {note.is_favorite && <Heart size={12} className="favorite-mark" fill="currentColor" aria-label="Favorita" />}
      </button>
      <button
        className="note-delete-action"
        type="button"
        title={`Excluir nota ${title}`}
        aria-label={`Excluir nota ${title}`}
        onClick={(event) => {
          event.stopPropagation();
          onDelete(note);
        }}
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
