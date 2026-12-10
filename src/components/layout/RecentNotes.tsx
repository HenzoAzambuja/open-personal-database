import { FileText, History } from "lucide-react";
import type { Note } from "../../types/models";

interface RecentNotesProps {
  notes: Note[];
  isLoading: boolean;
  error: string | null;
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
}

export function RecentNotes({ notes, isLoading, error, selectedNoteId, onSelectNote }: RecentNotesProps) {
  return (
    <section className="sidebar-section recent-notes-section">
      <div className="section-heading"><span>Recentes</span><History size={13} /></div>
      {isLoading ? <p className="sidebar-empty">Carregando...</p>
        : error ? <p className="sidebar-empty recent-error" role="alert">{error}</p>
          : notes.length === 0 ? <p className="sidebar-empty">Nenhuma nota aberta recentemente.</p>
            : notes.map((note) => (
              <button
                key={note.id}
                className={`note-row recent-note-row ${selectedNoteId === note.id ? "note-active" : ""}`}
                title={note.title}
                onClick={() => onSelectNote(note.id)}
              >
                <FileText size={13} />
                <span className="note-row-title">{note.title || "Sem título"}</span>
              </button>
            ))}
    </section>
  );
}
