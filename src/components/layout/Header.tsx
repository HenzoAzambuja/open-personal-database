import { ArrowLeft, ArrowRight, Database, Search, Save, CircleCheck, LoaderCircle, Settings } from "lucide-react";
import type { Note } from "../../types/models";

interface HeaderProps {
  query: string;
  results: Note[];
  isSearching: boolean;
  isDirty: boolean;
  isSaving: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isSettingsOpen: boolean;
  onQueryChange: (value: string) => void;
  onSelectResult: (id: string) => void;
  onSave: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onToggleSettings: () => void;
}

export function Header({
  query,
  results,
  isSearching,
  isDirty,
  isSaving,
  canGoBack,
  canGoForward,
  isSettingsOpen,
  onQueryChange,
  onSelectResult,
  onSave,
  onGoBack,
  onGoForward,
  onToggleSettings,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark"><Database size={18} /></div>
        <div>
          <strong>Open Personal Database</strong>
          <span>Seu espaço pessoal, local e privado</span>
        </div>
        <div className="history-controls" aria-label="Histórico interno de notas">
          <button className="icon-button" disabled={!canGoBack} onClick={onGoBack} title="Voltar à nota anterior">
            <ArrowLeft size={16} />
          </button>
          <button className="icon-button" disabled={!canGoForward} onClick={onGoForward} title="Avançar no histórico de notas">
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
      <div className="search-wrap">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="Pesquisar notas"
          placeholder="Pesquisar notas..."
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        {isSearching && <LoaderCircle size={15} className="spin" />}
        {query.trim() && !isSearching && results.length > 0 && (
          <div className="search-results">
            {results.slice(0, 8).map((note) => (
              <button key={note.id} onClick={() => onSelectResult(note.id)}>
                <strong>{note.title}</strong>
                <span>{note.content.replace(/\s+/g, " ").slice(0, 96) || "Sem conteúdo"}</span>
              </button>
            ))}
          </div>
        )}
        {query.trim() && !isSearching && results.length === 0 && (
          <div className="search-results search-empty">Nenhuma nota encontrada.</div>
        )}
      </div>
      <div className="save-status">
        {isSaving ? <><LoaderCircle size={15} className="spin" /> Salvando</>
          : isDirty ? <><span className="dirty-dot" /> Alterações pendentes</>
            : <><CircleCheck size={15} /> Salvo</>}
        <button className="icon-button save-button" onClick={onSave} disabled={!isDirty || isSaving} title="Salvar (Ctrl+S)">
          <Save size={16} />
        </button>
        <button
          className={`icon-button settings-toggle ${isSettingsOpen ? "settings-toggle-active" : ""}`}
          onClick={onToggleSettings}
          aria-label={isSettingsOpen ? "Fechar configurações" : "Abrir configurações"}
          aria-pressed={isSettingsOpen}
          title="Configurações"
        >
          <Settings size={16} />
        </button>
      </div>
    </header>
  );
}
