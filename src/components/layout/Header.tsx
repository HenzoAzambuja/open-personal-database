import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Database, Search, Save, CircleCheck, LoaderCircle, Settings, SlidersHorizontal, Star } from "lucide-react";
import type { Folder, Project, SearchFilters, SearchResult, Tag } from "../../types/models";

interface HeaderProps {
  query: string;
  results: SearchResult[];
  totalResults: number;
  hasMore: boolean;
  isSearching: boolean;
  isDirty: boolean;
  isSaving: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isSettingsOpen: boolean;
  filters: SearchFilters;
  folders: Folder[];
  projects: Project[];
  tags: Tag[];
  onQueryChange: (value: string) => void;
  onFiltersChange: (filters: SearchFilters) => void;
  onLoadMore: () => void;
  onSelectResult: (result: SearchResult) => void;
  onSave: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onToggleSettings: () => void;
}

const categoryLabels: Record<SearchResult["entityType"], string> = {
  note: "Notas",
  folder: "Pastas",
  project: "Projetos",
  task: "Tarefas",
  tag: "Tags",
};

function highlightedText(text: string) {
  const parts = text.split(/(<mark>|<\/mark>)/g);
  let marked = false;
  return parts.map((part, index) => {
    if (part === "<mark>") { marked = true; return null; }
    if (part === "</mark>") { marked = false; return null; }
    return marked ? <mark key={index}>{part}</mark> : part;
  });
}

export function Header(props: HeaderProps) {
  const {
    query, results, totalResults, hasMore, isSearching, isDirty, isSaving,
    canGoBack, canGoForward, isSettingsOpen, filters, folders, projects, tags,
    onQueryChange, onFiltersChange, onLoadMore, onSelectResult, onSave,
    onGoBack, onGoForward, onToggleSettings,
  } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const groupedResults = useMemo(() => {
    const groups = new Map<SearchResult["entityType"], SearchResult[]>();
    for (const result of results) {
      const group = groups.get(result.entityType) ?? [];
      group.push(result);
      groups.set(result.entityType, group);
    }
    return [...groups.entries()];
  }, [results]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === inputRef.current) {
        onQueryChange("");
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onQueryChange]);

  const update = <K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) =>
    onFiltersChange({ ...filters, [key]: value });

  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark"><Database size={18} /></div>
        <div>
          <strong>Open Personal Database</strong>
          <span>Seu espaço pessoal, local e privado</span>
        </div>
        <div className="history-controls" aria-label="Histórico interno de notas">
          <button className="icon-button" disabled={!canGoBack} onClick={onGoBack} title="Voltar à nota anterior"><ArrowLeft size={16} /></button>
          <button className="icon-button" disabled={!canGoForward} onClick={onGoForward} title="Avançar no histórico de notas"><ArrowRight size={16} /></button>
        </div>
      </div>
      <div className="search-wrap">
        <Search size={16} aria-hidden="true" />
        <input ref={inputRef} aria-label="Pesquisar todo o conteúdo" placeholder="Pesquisar notas, projetos, tarefas... (Ctrl+K)" value={query} onChange={(event) => onQueryChange(event.target.value)} />
        <button className="search-filter-toggle" aria-label="Filtros avançados" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}><SlidersHorizontal size={15} /></button>
        {isSearching && <LoaderCircle size={15} className="spin" />}
        {filtersOpen && (
          <div className="search-filter-panel">
            <label>Pasta<select value={filters.folderId ?? ""} onChange={(event) => update("folderId", event.target.value || null)}><option value="">Todas</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
            <label>Tag<select value={filters.tagId ?? ""} onChange={(event) => update("tagId", event.target.value || null)}><option value="">Todas</option>{tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}</select></label>
            <label className="search-checkbox"><input type="checkbox" checked={filters.favoriteOnly} onChange={(event) => update("favoriteOnly", event.target.checked)} /><Star size={13} /> Apenas favoritas</label>
            <label>Atualizada após<input type="date" value={filters.updatedAfter ?? ""} onChange={(event) => update("updatedAfter", event.target.value || null)} /></label>
            <label>Atualizada antes<input type="date" value={filters.updatedBefore ?? ""} onChange={(event) => update("updatedBefore", event.target.value || null)} /></label>
            <label>Status do projeto<select value={filters.projectStatus ?? ""} onChange={(event) => update("projectStatus", (event.target.value || null) as SearchFilters["projectStatus"])}><option value="">Todos</option><option value="active">Ativo</option><option value="paused">Pausado</option><option value="completed">Concluído</option><option value="archived">Arquivado</option></select></label>
            <label>Projeto da tarefa<select value={filters.projectId ?? ""} onChange={(event) => update("projectId", event.target.value || null)}><option value="">Todos</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
            <label>Status da tarefa<select value={filters.taskStatus ?? ""} onChange={(event) => update("taskStatus", (event.target.value || null) as SearchFilters["taskStatus"])}><option value="">Todos</option><option value="todo">A fazer</option><option value="in_progress">Em andamento</option><option value="done">Concluída</option></select></label>
            <label>Prioridade<select value={filters.taskPriority ?? ""} onChange={(event) => update("taskPriority", (event.target.value || null) as SearchFilters["taskPriority"])}><option value="">Todas</option><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option></select></label>
            <label>Prazo após<input type="date" value={filters.dueAfter ?? ""} onChange={(event) => update("dueAfter", event.target.value || null)} /></label>
            <label>Prazo antes<input type="date" value={filters.dueBefore ?? ""} onChange={(event) => update("dueBefore", event.target.value || null)} /></label>
            <label className="search-checkbox"><input type="checkbox" checked={filters.overdueOnly} onChange={(event) => update("overdueOnly", event.target.checked)} /> Apenas atrasadas</label>
            <button className="search-clear-filters" onClick={() => onFiltersChange({ folderId: null, favoriteOnly: false, tagId: null, updatedAfter: null, updatedBefore: null, projectStatus: null, projectId: null, taskStatus: null, taskPriority: null, dueAfter: null, dueBefore: null, overdueOnly: false })}>Limpar filtros</button>
          </div>
        )}
        {(query.trim() || Object.values(filters).some(Boolean)) && !isSearching && (
          <div className="search-results">
            {results.length === 0 ? <div className="search-empty">Nenhum resultado encontrado.</div> : groupedResults.map(([type, items]) => (
              <section className="search-result-group" key={type}>
                <h3>{categoryLabels[type]} <span>{items.length}</span></h3>
                {items.map((result) => (
                  <button key={`${result.entityType}:${result.entityId}`} onClick={() => { setFiltersOpen(false); onSelectResult(result); }}>
                    <strong>{highlightedText(result.title)}</strong>
                    <span>{highlightedText(result.snippet || result.description || result.folderName || result.projectName || result.status || "")}</span>
                    <small>{result.entityType === "note" && result.folderName ? `${result.folderName} · ` : ""}{result.entityType === "task" ? `${result.projectName ?? ""} · ${result.status ?? ""} · ${result.priority ?? ""}${result.dueDate ? ` · ${result.dueDate}` : ""}` : result.entityType === "project" ? result.status : result.isFavorite ? "Favorita" : ""}</small>
                  </button>
                ))}
              </section>
            ))}
            {hasMore && <button className="search-load-more" disabled={isSearching} onClick={onLoadMore}>Carregar mais ({results.length} de {totalResults})</button>}
          </div>
        )}
      </div>
      <div className="save-status">
        {isSaving ? <><LoaderCircle size={15} className="spin" /> Salvando</> : isDirty ? <><span className="dirty-dot" /> Alterações pendentes</> : <><CircleCheck size={15} /> Salvo</>}
        <button className="icon-button save-button" onClick={onSave} disabled={!isDirty || isSaving} title="Salvar (Ctrl+S)"><Save size={16} /></button>
        <button className={`icon-button settings-toggle ${isSettingsOpen ? "settings-toggle-active" : ""}`} onClick={onToggleSettings} aria-label={isSettingsOpen ? "Fechar configurações" : "Abrir configurações"} aria-pressed={isSettingsOpen} title="Configurações"><Settings size={16} /></button>
      </div>
    </header>
  );
}
