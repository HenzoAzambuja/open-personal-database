import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { AlertTriangle, LoaderCircle, Search, X } from "lucide-react";
import { useSearch } from "../../hooks/useSearch";
import { EMPTY_SEARCH_FILTERS } from "../../lib/searchFilters";
import type { Collection } from "../layout/Sidebar";
import type { Folder, Note, NoteTemplate, Project, SearchResult, Tag } from "../../types/models";
import {
  MAX_SEARCH_RESULTS,
  MAX_STATIC_MATCHES,
  buildEmptyStateEntityCommands,
  buildNavigationCommands,
  buildQuickActions,
  buildSearchResultCommands,
  buildTemplateCommands,
  filterCommands,
  groupCommands,
  sortCommandsByUsage,
  type CommandItem,
  type CommandRegistryContext,
} from "./commandRegistry";
import { CommandPaletteItem } from "./CommandPaletteItem";

const MIN_QUERY_LENGTH = 2;

export interface CommandPaletteProps {
  isOpen: boolean;
  query: string;
  shortcutLabel: string;
  theme: "light" | "dark";
  canCreateTask: boolean;
  usage: Record<string, number>;
  recentNotes: Note[];
  projects: Project[];
  folders: Folder[];
  tags: Tag[];
  onQueryChange: (value: string) => void;
  onClose: () => void;
  onRecordUsage: (id: string) => void;
  onCreateNote: () => void;
  onCreateProject: () => void;
  onCreateTask: () => void;
  onNavigate: (collection: Collection) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onSearchNotes: () => void;
  onOpenNote: (id: string) => void;
  onOpenSearchResult: (result: SearchResult) => void;
  templates?: NoteTemplate[];
  onUseTemplate?: (template?: NoteTemplate) => void;
  onManageTemplates?: () => void;
  onNewTemplate?: () => void;
}

function CommandPaletteDialog(props: CommandPaletteProps) {
  const trimmedQuery = props.query.trim();
  const searchQuery = trimmedQuery.length >= MIN_QUERY_LENGTH ? trimmedQuery : "";
  const search = useSearch(searchQuery, EMPTY_SEARCH_FILTERS);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const active = document.activeElement;
    previousFocusRef.current = active instanceof HTMLElement ? active : null;
    inputRef.current?.focus();
    return () => {
      const target = previousFocusRef.current;
      if (target && target.isConnected) target.focus();
    };
  }, []);

  const registryContext: CommandRegistryContext = {
    theme: props.theme,
    canCreateTask: props.canCreateTask,
    usage: props.usage,
    recentNotes: props.recentNotes,
    projects: props.projects,
    folders: props.folders,
    tags: props.tags,
    onCreateNote: props.onCreateNote,
    onCreateProject: props.onCreateProject,
    onCreateTask: props.onCreateTask,
    onNavigate: props.onNavigate,
    onOpenSettings: props.onOpenSettings,
    onToggleTheme: props.onToggleTheme,
    onSearchNotes: props.onSearchNotes,
    onOpenNote: props.onOpenNote,
    onOpenSearchResult: props.onOpenSearchResult,
    templates: props.templates ?? [],
    onUseTemplate: (template) => props.onUseTemplate?.(template),
    onManageTemplates: () => props.onManageTemplates?.(),
    onNewTemplate: () => props.onNewTemplate?.(),
  };

  const quickActions = sortCommandsByUsage(buildQuickActions(registryContext), props.usage);
  const navigationCommands = buildNavigationCommands(registryContext);
  const staticCommands = [...quickActions, ...navigationCommands];
  const filteredStatic = trimmedQuery
    ? filterCommands(staticCommands, trimmedQuery).slice(0, MAX_STATIC_MATCHES)
    : staticCommands;
  const searchCommands = searchQuery && !search.isSearching && !search.error
    ? buildSearchResultCommands(search.results, props.onOpenSearchResult)
    : [];
  const templateCommands = trimmedQuery
    ? filterCommands(
        buildTemplateCommands(registryContext.templates, (template) => registryContext.onUseTemplate(template)),
        trimmedQuery,
      ).slice(0, MAX_SEARCH_RESULTS)
    : [];
  const entitySuggestions = trimmedQuery ? [] : buildEmptyStateEntityCommands(registryContext);
  const commands = trimmedQuery
    ? [...filteredStatic, ...searchCommands, ...templateCommands]
    : [...filteredStatic, ...entitySuggestions];
  const groups = groupCommands(commands);
  const flatItems = groups.flatMap((group) => group.items);

  const isSearchActive = searchQuery.length > 0;
  const showLoading = isSearchActive && search.isSearching;
  const showError = isSearchActive && Boolean(search.error);
  const searchSettled = isSearchActive && !search.isSearching && !search.error;
  const showShortQueryHint = trimmedQuery.length > 0 && trimmedQuery.length < MIN_QUERY_LENGTH;
  const showNoContentResultsHint = searchSettled && searchCommands.length === 0 && flatItems.length > 0;
  const showMoreHint = searchSettled && searchCommands.length > 0 && search.total > searchCommands.length;
  const showEmpty = flatItems.length === 0 && !showLoading && !showError && !showShortQueryHint;

  useEffect(() => {
    setActiveIndex(0);
  }, [props.query]);

  useEffect(() => {
    setActiveIndex((current) => (flatItems.length === 0 ? 0 : Math.min(current, flatItems.length - 1)));
  }, [flatItems.length]);

  useEffect(() => {
    const element = resultsRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  const execute = useCallback((item: CommandItem) => {
    if (item.category === "action" || item.category === "navigation") {
      props.onRecordUsage(item.id);
    }
    props.onClose();
    item.execute();
  }, [props.onClose, props.onRecordUsage]);

  const moveActive = useCallback((delta: number) => {
    setActiveIndex((current) => {
      if (flatItems.length === 0) return 0;
      return (current + delta + flatItems.length) % flatItems.length;
    });
  }, [flatItems.length]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      props.onClose();
      return;
    }

    if (event.key === "Tab") {
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (event.target !== inputRef.current) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      moveActive(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveActive(-1);
      return;
    }
    if (event.key === "Enter") {
      const item = flatItems[activeIndex];
      if (!item) return;
      event.preventDefault();
      event.stopPropagation();
      execute(item);
    }
  };

  const activeOptionId = flatItems.length > 0 ? `command-palette-option-${activeIndex}` : undefined;

  return (
    <div
      className="command-palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-labelledby="command-palette-title"
        onKeyDown={handleKeyDown}
      >
        <h2 id="command-palette-title" className="command-palette-sr-only">
          Paleta de comandos
        </h2>

        <div className="command-palette-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            aria-label="Buscar ou executar um comando"
            placeholder="Buscar ou executar um comando..."
            value={props.query}
            onChange={(event) => props.onQueryChange(event.target.value)}
          />
          {search.isSearching && searchQuery && (
            <LoaderCircle size={15} className="spin" aria-hidden="true" />
          )}
          {props.query && (
            <button
              type="button"
              className="command-palette-clear"
              aria-label="Limpar pesquisa"
              onClick={() => {
                props.onQueryChange("");
                inputRef.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            className="command-palette-close"
            aria-label="Fechar paleta de comandos"
            onClick={props.onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="command-palette-results" ref={resultsRef}>
          <div
            id="command-palette-listbox"
            role="listbox"
            aria-label="Resultados de comandos"
          >
            {groups.map((group) => (
              <section
                className="command-palette-group"
                key={group.category.id}
                role="group"
                aria-labelledby={`command-palette-group-${group.category.id}`}
              >
                <div
                  className="command-palette-group-heading"
                  id={`command-palette-group-${group.category.id}`}
                >
                  <span>{group.category.label}</span>
                  <small>{group.items.length}</small>
                </div>
                {group.items.map((item) => {
                  const index = flatItems.indexOf(item);
                  return (
                    <CommandPaletteItem
                      key={item.id}
                      item={item}
                      index={index}
                      active={index === activeIndex}
                      onSelect={execute}
                      onHover={setActiveIndex}
                    />
                  );
                })}
              </section>
            ))}
          </div>

          {showLoading && (
            <div className="command-palette-state" role="status">
              <LoaderCircle size={14} className="spin" aria-hidden="true" />
              Buscando...
            </div>
          )}

          {showError && (
            <div className="command-palette-state command-palette-state-error" role="alert">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{search.error}</span>
              <button type="button" onClick={() => search.refresh()}>
                Tentar novamente
              </button>
            </div>
          )}

          {showShortQueryHint && (
            <p className="command-palette-hint">
              Digite pelo menos {MIN_QUERY_LENGTH} caracteres para pesquisar no conteúdo.
            </p>
          )}

          {showNoContentResultsHint && (
            <p className="command-palette-hint">Nenhum item do conteúdo corresponde à busca.</p>
          )}

          {showMoreHint && (
            <p className="command-palette-hint">
              Mostrando os primeiros {MAX_SEARCH_RESULTS} resultados. Refine a busca para ver mais.
            </p>
          )}

          {showEmpty && (
            <div className="command-palette-empty" role="status">
              <Search size={20} aria-hidden="true" />
              <strong>{trimmedQuery ? "Nenhum resultado encontrado" : "Nenhum comando disponível"}</strong>
              <span>
                {trimmedQuery
                  ? "Tente outros termos ou verifique a ortografia."
                  : "Não há comandos disponíveis no momento."}
              </span>
            </div>
          )}
        </div>

        <div className="command-palette-announcer" role="status" aria-live="polite">
          {showLoading
            ? "Pesquisando"
            : flatItems.length > 0
              ? `${flatItems.length} resultados disponíveis`
              : "Nenhum resultado"}
        </div>

        <footer className="command-palette-footer" aria-label="Atalhos da paleta de comandos">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navegar</span>
          <span><kbd>Enter</kbd> Selecionar</span>
          <span><kbd>Esc</kbd> Fechar</span>
          <span><kbd>{props.shortcutLabel}</kbd> Abrir</span>
        </footer>
      </section>
    </div>
  );
}

/**
 * The dialog only mounts while open, so its search hook and listeners are not
 * active in the background.
 */
export function CommandPalette(props: CommandPaletteProps) {
  if (!props.isOpen) return null;
  return <CommandPaletteDialog {...props} />;
}
