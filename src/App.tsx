import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Editor } from "./components/editor/Editor";
import { MainLayout } from "./components/layout/MainLayout";
import { Dashboard } from "./components/projects/Dashboard";
import { ProjectDetails } from "./components/projects/ProjectDetails";
import { ProjectEditDialog } from "./components/projects/ProjectEditDialog";
import { SettingsPage } from "./components/settings/SettingsPage";
import type { Collection } from "./components/layout/Sidebar";
import { useDashboard } from "./hooks/useDashboard";
import { useFolders } from "./hooks/useFolders";
import { useBacklinks } from "./hooks/useBacklinks";
import { useNotes } from "./hooks/useNotes";
import { useProjects } from "./hooks/useProjects";
import { useRecentNotes } from "./hooks/useRecentNotes";
import { useSearch } from "./hooks/useSearch";
import { useTags } from "./hooks/useTags";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { usePreferences } from "./hooks/usePreferences";
import { resolveNoteLinkTarget } from "./lib/noteLinks";
import { confirmNoteDeletion } from "./lib/noteDeletion";
import {
  appendNoteNavigation,
  emptyNoteHistory,
  moveNoteHistory,
  removeNoteFromHistory,
  type NoteHistory,
} from "./lib/noteHistory";
import { noteService } from "./services/noteService";
import type { Note, NoteLinkTarget, Project, SearchFilters, SearchResult } from "./types/models";
import "./App.css";

const emptySearchFilters: SearchFilters = {
  folderId: null, favoriteOnly: false, tagId: null, updatedAfter: null, updatedBefore: null,
  projectStatus: null, projectId: null, taskStatus: null, taskPriority: null,
  dueAfter: null, dueBefore: null, overdueOnly: false,
};

function App() {
  const notes = useNotes();
  const recent = useRecentNotes();
  const folders = useFolders();
  const projects = useProjects();
  const dashboard = useDashboard();
  const tags = useTags();
  const [query, setQuery] = useState("");
  const [searchFilters, setSearchFilters] = useState<SearchFilters>(emptySearchFilters);
  const search = useSearch(query, searchFilters);
  const [collection, setCollection] = useState<Collection>({ type: "dashboard" });
  const [taskToOpen, setTaskToOpen] = useState<string | null>(null);
  const [collectionNotes, setCollectionNotes] = useState<Note[]>([]);
  const [collectionRevision, setCollectionRevision] = useState(0);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [noteHistory, setNoteHistory] = useState<NoteHistory>(emptyNoteHistory);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null);
  const noteHistoryRef = useRef(noteHistory);
  const pendingNoteDeletesRef = useRef(new Set<string>());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const navigationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const { preferences, resolvedTheme, savePreferences, resetPreferences } = usePreferences();

  const updateNoteHistory = useCallback((next: NoteHistory) => {
    noteHistoryRef.current = next;
    setNoteHistory(next);
  }, []);

  const recordNoteNavigation = useCallback((id: string) => {
    updateNoteHistory(appendNoteNavigation(noteHistoryRef.current, id));
  }, [updateNoteHistory]);

  const navigateToNoteById = useCallback((id: string, historyIndex?: number) => {
    const operation = navigationQueueRef.current.then(async () => {
      await notes.selectNote(id);
      if (historyIndex === undefined) {
        recordNoteNavigation(id);
      } else {
        updateNoteHistory({ ...noteHistoryRef.current, index: historyIndex });
      }
      setCollection({ type: "all" });
    });
    navigationQueueRef.current = operation.catch(() => undefined);
    return operation;
  }, [notes.selectNote, recordNoteNavigation, updateNoteHistory]);

  const backlinks = useBacklinks(notes.selectedNote?.id ?? null, notes.notes);
  const recentNotesRevision = useMemo(
    () => JSON.stringify(notes.notes.map(({ id, title }) => [id, title])),
    [notes.notes],
  );

  useEffect(() => {
    void recent.refresh().catch(() => undefined);
  }, [notes.selectedNote?.id, recentNotesRevision, recent.refresh]);

  useEffect(() => {
    let active = true;
    if (collection.type === "project") {
      void noteService.inProject(collection.id).then((result) => {
        if (active) {
          setCollectionNotes(result);
          setCollectionError(null);
        }
      }).catch((reason: unknown) => {
        if (active) setCollectionError(`Falha ao carregar o projeto: ${String(reason)}`);
      });
    } else if (collection.type === "tag") {
      void noteService.withTag(collection.id).then((result) => {
        if (active) {
          setCollectionNotes(result);
          setCollectionError(null);
        }
      }).catch((reason: unknown) => {
        if (active) setCollectionError(`Falha ao carregar notas da tag: ${String(reason)}`);
      });
    } else {
      setCollectionNotes([]);
      setCollectionError(null);
    }
    return () => { active = false; };
  }, [collection, collectionRevision]);

  const visibleNotes = useMemo(() => {
    if (collection.type === "favorites") return notes.notes.filter((note) => note.is_favorite);
    if (collection.type === "folder") return notes.notes.filter((note) => note.folder_id === collection.id);
    if (collection.type === "project" || collection.type === "tag") {
      return collectionNotes.flatMap((item) => {
        const note = notes.notes.find((candidate) => candidate.id === item.id);
        if (note) return [note];
        return notes.isLoading ? [item] : [];
      });
    }
    return notes.notes;
  }, [collection, collectionNotes, notes.isLoading, notes.notes]);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
    } catch (reason) {
      setActionError(String(reason));
    }
  }, []);

  const moveInNoteHistory = useCallback((offset: -1 | 1) => {
    const destination = moveNoteHistory(noteHistoryRef.current, offset);
    if (!destination) return;
    void run(async () => {
      await navigateToNoteById(destination.id, destination.index);
    });
  }, [navigateToNoteById, run]);

  const selectNote = useCallback((id: string) => {
    setSettingsOpen(false);
    void run(() => navigateToNoteById(id));
  }, [navigateToNoteById, run]);

  const restoreCompleted = useCallback(async () => {
    await Promise.all([
      notes.resetAfterRestore(),
      folders.reload(),
      projects.reload(),
      tags.reload(),
    ]);
    await Promise.all([
      recent.refresh(),
      dashboard.refresh(),
    ]);
    setCollection({ type: "dashboard" });
    updateNoteHistory(emptyNoteHistory);
  }, [dashboard.refresh, folders.reload, notes.resetAfterRestore, projects.reload, recent.refresh, tags.reload, updateNoteHistory]);

  const selectCollection = useCallback((next: Collection) => {
    setSettingsOpen(false);
    if ((next.type === "dashboard" || next.type === "project") && notes.isDirty) {
      void notes.saveCurrent().catch(() => undefined);
    }
    if (next.type === "dashboard") {
      void dashboard.refresh().catch(() => undefined);
    }
    setCollection(next);
  }, [dashboard.refresh, notes.isDirty, notes.saveCurrent]);

  const selectSearchResult = useCallback((result: SearchResult) => {
    setQuery("");
    setSearchFilters(emptySearchFilters);
    setTaskToOpen(result.entityType === "task" ? result.entityId : null);
    if (result.entityType === "note") {
      selectNote(result.entityId);
    } else if (result.entityType === "folder") {
      selectCollection({ type: "folder", id: result.entityId });
    } else if (result.entityType === "tag") {
      selectCollection({ type: "tag", id: result.entityId });
    } else if (result.entityType === "project") {
      selectCollection({ type: "project", id: result.entityId });
    } else if (result.projectId) {
      selectCollection({ type: "project", id: result.projectId });
    }
  }, [selectCollection, selectNote]);

  const deleteNoteWithConfirmation = useCallback((note: Note) => {
    if (pendingNoteDeletesRef.current.has(note.id)) return;
    const currentNote = notes.selectedNote?.id === note.id ? notes.selectedNote : note;
    if (!confirmNoteDeletion(currentNote.title)) return;
    pendingNoteDeletesRef.current.add(note.id);
    void run(async () => {
      try {
        await notes.deleteNote(note.id);
        search.refresh();
        const result = removeNoteFromHistory(noteHistoryRef.current, note.id);
        updateNoteHistory(result.history);
        if (result.selectedId) {
          await navigateToNoteById(result.selectedId, result.history.index);
        }
      } finally {
        pendingNoteDeletesRef.current.delete(note.id);
      }
    });
  }, [navigateToNoteById, notes.deleteNote, notes.selectedNote, run, search.refresh, updateNoteHistory]);

  const createNote = useCallback((folderId?: string | null) => {
    setSettingsOpen(false);
    void run(async () => {
      const created = await notes.createNote(folderId ?? null);
      await navigateToNoteById(created.id);
      setCollection(folderId ? { type: "folder", id: folderId } : { type: "all" });
    });
  }, [navigateToNoteById, notes.createNote, run]);

  const createFolder = useCallback((parentId?: string | null) => {
    const name = window.prompt("Nome da nova pasta:")?.trim();
    if (name) void run(() => folders.create(name, parentId ?? null));
  }, [folders.create, run]);

  const deleteFolder = useCallback((id: string) => {
    void run(async () => {
      await notes.saveCurrent();
      await folders.remove(id);
      if (notes.selectedNote?.folder_id === id) {
        notes.updateDraft({ folder_id: null });
        await notes.saveCurrent();
      }
      await notes.reload();
      if (collection.type === "folder" && collection.id === id) setCollection({ type: "all" });
    });
  }, [collection, folders.remove, notes.reload, notes.saveCurrent, notes.selectedNote, notes.updateDraft, run]);

  const createProject = useCallback(() => {
    const name = window.prompt("Nome do projeto:")?.trim();
    if (name) {
      void run(async () => {
        await projects.create(name);
        await dashboard.refresh();
      });
    }
  }, [dashboard.refresh, projects.create, run]);

  const updateProjectRecord = useCallback(async (project: (typeof projects.projects)[number]) => {
    await projects.update(project);
    await projects.reload();
    await dashboard.refresh();
  }, [dashboard.refresh, projects.reload, projects.update]);

  const editProject = useCallback((project: Project) => {
    setProjectToEdit(project);
  }, []);

  const removeProjectRecord = useCallback(async (id: string) => {
    await projects.remove(id);
    if (collection.type === "project" && collection.id === id) {
      setCollection({ type: "dashboard" });
    }
    await dashboard.refresh();
  }, [collection, dashboard.refresh, projects.remove]);

  const deleteProject = useCallback((id: string) => {
    void run(() => removeProjectRecord(id));
  }, [removeProjectRecord, run]);

  const createTag = useCallback(() => {
    const name = window.prompt("Nome da nova tag:")?.trim();
    if (name) void run(() => tags.create(name));
  }, [run, tags.create]);

  const renameTag = useCallback((id: string, name: string) => {
    void run(() => tags.rename(id, name));
  }, [run, tags.rename]);

  const deleteTag = useCallback((id: string) => {
    void run(async () => {
      await tags.remove(id);
      if (collection.type === "tag" && collection.id === id) setCollection({ type: "all" });
    });
  }, [collection, run, tags.remove]);

  const save = useCallback(() => {
    void run(notes.saveCurrent);
  }, [notes.saveCurrent, run]);

  useKeyboardShortcuts(preferences.shortcuts, {
    focusSearch: () => searchInputRef.current?.focus(),
    saveNote: save,
  });

  const navigateToNote = useCallback((target: NoteLinkTarget) => {
    const destination = resolveNoteLinkTarget(target, notes.notes);
    if (destination) {
      setCollection({ type: "all" });
      selectNote(destination.id);
    } else {
      setActionError(target.type === "id"
        ? "A nota de destino não foi encontrada; talvez tenha sido excluída."
        : `A nota "${target.value}" não foi encontrada.`);
    }
  }, [notes.notes, selectNote]);

  const resolveTitleNote = useCallback(async (
    sourceId: string,
    title: string,
    targetId: string,
  ) => {
    await run(async () => {
      await notes.saveCurrent();
      await noteService.resolveTitleLink(sourceId, title, targetId);
      await navigateToNoteById(targetId);
    });
  }, [navigateToNoteById, notes.saveCurrent, run]);

  const createNoteFromReference = useCallback(async (sourceId: string, title: string) => {
    await run(async () => {
      setSettingsOpen(false);
      const created = await notes.createNote(null, title);
      await noteService.resolveTitleLink(sourceId, title, created.id);
      backlinks.refresh();
      await navigateToNoteById(created.id);
      setCollection({ type: "all" });
    });
  }, [backlinks.refresh, navigateToNoteById, notes.createNote, run]);

  const error = actionError || notes.error || folders.error || projects.error || tags.error || search.error || collectionError;

  return (
    <MainLayout
      header={{
        query,
        results: search.results,
        totalResults: search.total,
        hasMore: search.hasMore,
        isSearching: search.isSearching,
        isDirty: notes.isDirty,
        isSaving: notes.isSaving,
        canGoBack: noteHistory.index > 0,
        canGoForward: noteHistory.index >= 0 && noteHistory.index < noteHistory.ids.length - 1,
        isSettingsOpen: settingsOpen,
        filters: searchFilters,
        folders: folders.folders,
        projects: projects.projects,
        tags: tags.tags,
        onQueryChange: setQuery,
        onFiltersChange: setSearchFilters,
        onLoadMore: search.loadMore,
        onSelectResult: selectSearchResult,
        onSave: save,
        searchInputRef,
        onGoBack: () => moveInNoteHistory(-1),
        onGoForward: () => moveInNoteHistory(1),
        onToggleSettings: () => setSettingsOpen((current) => !current),
      }}
      sidebar={{
        folders: folders.folders,
        notes: notes.notes,
        projects: projects.projects,
        tags: tags.tags,
        visibleNotes,
        recentNotes: recent.recentNotes,
        recentNotesLoading: recent.isLoading,
        recentNotesError: recent.error,
        onDeleteNote: deleteNoteWithConfirmation,
        selectedNoteId: notes.selectedNote?.id ?? null,
        collection,
        onSelectCollection: selectCollection,
        onSelectNote: selectNote,
        onCreateNote: createNote,
        onCreateFolder: createFolder,
        onRenameFolder: (id, name) => { void run(() => folders.rename(id, name)); },
        onDeleteFolder: deleteFolder,
        onCreateProject: createProject,
        onEditProject: editProject,
        onDeleteProject: deleteProject,
        onCreateTag: createTag,
        onRenameTag: renameTag,
        onDeleteTag: deleteTag,
      }}
    >
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span><button aria-label="Fechar mensagem" onClick={() => { setActionError(null); notes.dismissError(); }}><X size={15} /></button>
        </div>
      )}
      <ProjectEditDialog
        project={projectToEdit}
        onClose={() => setProjectToEdit(null)}
        onSave={updateProjectRecord}
      />
      {settingsOpen ? (
        <SettingsPage
          preferences={preferences}
          onSavePreferences={savePreferences}
          onResetPreferences={resetPreferences}
          onPrepareOperation={notes.saveCurrent}
          onRestored={restoreCompleted}
        />
      ) : collection.type === "dashboard" ? (
        <Dashboard
          data={dashboard.data}
          isLoading={dashboard.isLoading}
          error={dashboard.error}
          onOpenProject={(projectId) => selectCollection({ type: "project", id: projectId })}
          onCreateProject={createProject}
          onRefresh={dashboard.refresh}
        />
      ) : collection.type === "project" ? (
        <ProjectDetails
          projectId={collection.id}
          taskIdToOpen={taskToOpen}
          onTaskOpened={() => setTaskToOpen(null)}
          onBackToDashboard={() => selectCollection({ type: "dashboard" })}
          onSelectNote={selectNote}
          onUpdateProject={updateProjectRecord}
          onDeleteProject={removeProjectRecord}
          onDataChanged={async () => {
            await dashboard.refresh();
          }}
        />
      ) : (
        <>
          {notes.isLoading && !notes.selectedNote ? (
            <div className="loading-state">Carregando dados locais...</div>
          ) : (
            <Editor
              note={notes.selectedNote}
              notes={notes.notes}
              folders={folders.folders}
              projects={projects.projects}
              tags={tags.tags}
              preferences={preferences.editor}
              globalTheme={resolvedTheme}
              isDirty={notes.isDirty}
              isSaving={notes.isSaving}
              backlinks={backlinks.backlinks}
              backlinksLoading={backlinks.isLoading}
              backlinksError={backlinks.error}
              onChange={notes.updateDraft}
              onSave={save}
              onToggleFavorite={() => {
                if (notes.selectedNote) void run(() => notes.setFavorite(notes.selectedNote!.id, !notes.selectedNote!.is_favorite));
              }}
              onDeleteNote={() => {
                if (notes.selectedNote) deleteNoteWithConfirmation(notes.selectedNote);
              }}
              onSelectBacklink={selectNote}
              onNavigateNote={navigateToNote}
              onResolveNoteLink={resolveTitleNote}
              onCreateNoteFromLink={createNoteFromReference}
              onAddProject={async (projectId, noteId) => {
                await projects.addNote(projectId, noteId);
                setCollectionRevision((revision) => revision + 1);
              }}
              onRemoveProject={async (projectId, noteId) => {
                await projects.removeNote(projectId, noteId);
                setCollectionRevision((revision) => revision + 1);
              }}
              onAddTag={async (noteId, tagId) => {
                await tags.addToNote(noteId, tagId);
                setCollectionRevision((revision) => revision + 1);
              }}
              onRemoveTag={async (noteId, tagId) => {
                await tags.removeFromNote(noteId, tagId);
                setCollectionRevision((revision) => revision + 1);
              }}
            />
          )}
        </>
      )}
    </MainLayout>
  );
}

export default App;
