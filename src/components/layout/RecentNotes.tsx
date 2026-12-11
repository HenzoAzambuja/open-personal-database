import { History } from "lucide-react";
import type { Note } from "../../types/models";
import { NoteListItem } from "./NoteListItem";

interface RecentNotesProps {
  notes: Note[];
  isLoading: boolean;
  error: string | null;
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
  onDeleteNote: (note: Note) => void;
}

export function RecentNotes({ notes, isLoading, error, selectedNoteId, onSelectNote, onDeleteNote }: RecentNotesProps) {
  const displayedNotes = notes.slice(0, 4);
  return (
    <section className="sidebar-section recent-notes-section">
      <div className="section-heading"><span>Recentes</span><History size={13} /></div>
      {isLoading ? <p className="sidebar-empty">Carregando...</p>
        : error ? <p className="sidebar-empty recent-error" role="alert">{error}</p>
          : displayedNotes.length === 0 ? <p className="sidebar-empty">Nenhuma nota aberta recentemente.</p>
            : displayedNotes.map((note) => (
              <NoteListItem
                key={note.id}
                note={note}
                variant="recent"
                selected={selectedNoteId === note.id}
                onSelect={onSelectNote}
                onDelete={onDeleteNote}
              />
            ))}
    </section>
  );
}
