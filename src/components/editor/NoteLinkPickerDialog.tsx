import type { RefObject } from "react";
import { FilePlus2, FileText, X } from "lucide-react";
import type { Note } from "../../types/models";

interface NoteLinkPickerDialogProps {
  pendingNoteLinkTitle: string | null;
  isResolvingNoteLink: boolean;
  candidates: Note[];
  availableNotes: Note[];
  searchResults: Note[];
  query: string;
  describeCandidate: (candidate: Note) => string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onSelectCandidate: (targetId: string) => void;
  onCreateNote: () => void;
  onInsertLink: (target: Note) => void;
}

export function NoteLinkPickerDialog({
  pendingNoteLinkTitle,
  isResolvingNoteLink,
  candidates,
  availableNotes,
  searchResults,
  query,
  describeCandidate,
  searchInputRef,
  onQueryChange,
  onClose,
  onSelectCandidate,
  onCreateNote,
  onInsertLink,
}: NoteLinkPickerDialogProps) {
  return (
    <div className="note-link-backdrop" onClick={onClose}>
      <section
        className="note-link-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="note-link-dialog-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className="note-link-dialog-heading">
          <div>
            <h3 id="note-link-dialog-title">
              {pendingNoteLinkTitle ? "Resolver referência" : "Ligar a outra nota"}
            </h3>
            <p>
              {pendingNoteLinkTitle
                ? "Escolha o destino de “" + pendingNoteLinkTitle + "” ou crie uma nota com esse título."
                : "Escolha uma nota; a ligação usa o ID e sobrevive a renomeações."}
            </p>
          </div>
          <button className="icon-button" aria-label="Fechar" onClick={onClose}><X size={16} /></button>
        </div>
        {!pendingNoteLinkTitle && (
          <input
            ref={searchInputRef}
            className="note-link-search"
            type="search"
            placeholder="Pesquisar notas..."
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onClose();
            }}
            aria-label="Pesquisar notas para ligar"
          />
        )}
        <div className="note-link-results">
          {pendingNoteLinkTitle ? (
            candidates.length ? (
              candidates.map((item) => (
                <button
                  className="note-link-candidate"
                  key={item.id}
                  disabled={isResolvingNoteLink}
                  onClick={() => onSelectCandidate(item.id)}
                >
                  <FileText size={15} />
                  <span>
                    <strong>{item.title || "Sem título"}</strong>
                    <small>{describeCandidate(item)}</small>
                  </span>
                </button>
              ))
            ) : (
              <>
                <p className="note-link-empty">Nenhuma nota corresponde exatamente a essa referência.</p>
                <button
                  className="note-link-create"
                  disabled={isResolvingNoteLink}
                  onClick={onCreateNote}
                >
                  <FilePlus2 size={15} />
                  <span>Criar nota “{pendingNoteLinkTitle}”</span>
                </button>
              </>
            )
          ) : !availableNotes.length ? (
            <p className="note-link-empty">Não há outras notas disponíveis. Crie outra nota primeiro.</p>
          ) : !searchResults.length ? (
            <p className="note-link-empty">Nenhuma nota corresponde à pesquisa.</p>
          ) : searchResults.map((item) => (
            <button key={item.id} onClick={() => onInsertLink(item)}>
              <FileText size={15} />
              <span>{item.title || "Sem título"}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
