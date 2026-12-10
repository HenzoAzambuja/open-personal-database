import { FileText, Link2 } from "lucide-react";
import type { Note } from "../../types/models";

interface BacklinksPanelProps {
  notes: Note[];
  isLoading: boolean;
  error: string | null;
  onSelectNote: (id: string) => void;
}

export function BacklinksPanel({ notes, isLoading, error, onSelectNote }: BacklinksPanelProps) {
  return (
    <section className="backlinks-panel" aria-live="polite">
      <div className="backlinks-heading">
        <div><Link2 size={15} /><strong>Backlinks</strong></div>
        <span>{notes.length} {notes.length === 1 ? "nota" : "notas"}</span>
      </div>
      {isLoading ? <p className="backlinks-state">Carregando referências...</p>
        : error ? <p className="backlinks-state backlinks-error" role="alert">{error}</p>
          : notes.length === 0 ? <p className="backlinks-state">Nenhuma nota faz referência a esta.</p>
            : (
              <div className="backlinks-list">
                {notes.map((note) => (
                  <button key={note.id} title={`Abrir ${note.title}`} onClick={() => onSelectNote(note.id)}>
                    <FileText size={14} />
                    <span>{note.title || "Sem título"}</span>
                  </button>
                ))}
              </div>
            )}
    </section>
  );
}
