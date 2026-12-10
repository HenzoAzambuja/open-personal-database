import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Editor } from "./components/editor/Editor";
import { MainLayout } from "./components/layout/MainLayout";
import { BackupSettings } from "./components/settings/BackupSettings";
import type { Collection } from "./components/layout/Sidebar";
import { useFolders } from "./hooks/useFolders";
import { useNotes } from "./hooks/useNotes";
import { useProjects } from "./hooks/useProjects";
import { useSearch } from "./hooks/useSearch";
import { useTags } from "./hooks/useTags";
import { resolveNoteLinkTarget } from "./lib/noteLinks";
import { noteService } from "./services/noteService";
import type { Note, NoteLinkTarget, ProjectStatus } from "./types/models";
import "./App.css";

const projectStatuses: ProjectStatus[] = ["active", "paused", "completed", "archived"];

interface NoteHistory {
  ids: string[];
  index: number;
}

function App() {
  const notes = useNotes();
  const folders = useFolders();
  const projects = useProjects();
  const tags = useTags();
  const [query, setQuery] = useState("");
  const search = useSearch(query);
  const [collection, setCollection] = useState<Collection>({ type: "all" });
  const [collectionNotes, setCollectionNotes] = useState<Note[]>([]);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [noteHistory, setNoteHistory] = useState<NoteHistory>({ ids: [], index: -1 });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const noteHistoryRef = useRef(noteHistory);

  const updateNoteHistory = useCallback((next: NoteHistory) => {
    noteHistoryRef.current = next;
    setNoteHistory(next);
  }, []);

  const recordNoteNavigation = useCallback((id: string) => {
    const current = noteHistoryRef.current;
    const ids = current.ids.slice(0, current.index + 1);
    if (ids[ids.length - 1] === id) return;
    ids.push(id);
    updateNoteHistory({ ids, index: ids.length - 1 });
  }, [updateNoteHistory]);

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
  }, [collection]);

  const visibleNotes = useMemo(() => {
    if (collection.type === "favorites") return notes.notes.filter((note) => note.is_favorite);
    if (collection.type === "folder") return notes.notes.filter((note) => note.folder_id === collection.id);
    if (collection.type === "project" || collection.type === "tag") {
      return collectionNotes.map((item) => notes.notes.find((note) => note.id === item.id) ?? item);
    }
    return notes.notes;
  }, [collection, collectionNotes, notes.notes]);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
    } catch (reason) {
      setActionError(String(reason));
    }
  }, []);

  const moveInNoteHistory = useCallback((offset: -1 | 1) => {
    const nextIndex = noteHistoryRef.current.index + offset;
    const id = noteHistoryRef.current.ids[nextIndex];
    if (!id) return;
    void run(async () => {
      await notes.selectNote(id);
      updateNoteHistory({ ...noteHistoryRef.current, index: nextIndex });
      setCollection({ type: "all" });
    });
  }, [notes.selectNote, run, updateNoteHistory]);

  const selectNote = useCallback((id: string) => {
    setSettingsOpen(false);
    void run(async () => {
      await notes.selectNote(id);
      recordNoteNavigation(id);
    });
  }, [notes.selectNote, recordNoteNavigation, run]);

  const restoreCompleted = useCallback(async () => {
    await Promise.all([
      notes.resetAfterRestore(),
      folders.reload(),
      projects.reload(),
      tags.reload(),
    ]);
    setCollection({ type: "all" });
    updateNoteHistory({ ids: [], index: -1 });
  }, [folders.reload, notes.resetAfterRestore, projects.reload, tags.reload, updateNoteHistory]);

  const selectCollection = useCallback((next: Collection) => {
    setSettingsOpen(false);
    setCollection(next);
  }, []);

  const deleteSelectedNote = useCallback((note: Note) => {
    if (!window.confirm(`Excluir a nota "${note.title}"? Essa ação não pode ser desfeita.`)) return;
    void run(async () => {
      await notes.deleteNote(note.id);
      const current = noteHistoryRef.current;
      const oldIndex = current.ids.lastIndexOf(note.id);
      const ids = current.ids.filter((id) => id !== note.id);
      let index = current.index;
      if (current.ids[current.index] === note.id) {
        index = Math.min(Math.max(current.index - 1, -1), ids.length - 1);
      } else if (oldIndex >= 0 && oldIndex < current.index) {
        index -= 1;
      }
      updateNoteHistory({ ids, index });
      const previousNoteId = ids[index];
      if (previousNoteId) {
        await notes.selectNote(previousNoteId);
        setCollection({ type: "all" });
      }
    });
  }, [notes.deleteNote, notes.selectNote, run, updateNoteHistory]);

  const createNote = useCallback((folderId?: string | null) => {
    setSettingsOpen(false);
    void run(async () => {
      const created = await notes.createNote(folderId ?? null);
      recordNoteNavigation(created.id);
      setCollection(folderId ? { type: "folder", id: folderId } : { type: "all" });
    });
  }, [notes.createNote, recordNoteNavigation, run]);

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
    if (name) void run(() => projects.create(name));
  }, [projects.create, run]);

  const editProject = useCallback((project: (typeof projects.projects)[number]) => {
    const name = window.prompt("Nome do projeto:", project.name)?.trim();
    if (!name) return;
    const status = window.prompt(`Status (${projectStatuses.join(", ")}):`, project.status);
    if (!status || !projectStatuses.includes(status as ProjectStatus)) {
      if (status !== null) setActionError("Status inválido.");
      return;
    }
    const description = window.prompt("Descrição (opcional):", project.description ?? "");
    if (description === null) return;
    void run(() => projects.update({
      ...project,
      name,
      status: status as ProjectStatus,
      description: description.trim() || null,
    }));
  }, [projects.projects, projects.update, run]);

  const deleteProject = useCallback((id: string) => {
    void run(async () => {
      await projects.remove(id);
      if (collection.type === "project" && collection.id === id) setCollection({ type: "all" });
    });
  }, [collection, projects.remove, run]);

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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (notes.isDirty) save();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [notes.isDirty, save]);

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

  const error = actionError || notes.error || folders.error || projects.error || tags.error || search.error || collectionError;
  const activeTitle = collection.type === "project"
    ? projects.projects.find((project) => project.id === collection.id)?.name
    : collection.type === "tag"
      ? tags.tags.find((tag) => tag.id === collection.id)?.name
      : collection.type === "folder"
        ? folders.folders.find((folder) => folder.id === collection.id)?.name
        : collection.type === "favorites" ? "Favoritas" : "Todas as notas";

  return (
    <MainLayout
      header={{
        query,
        results: search.results,
        isSearching: search.isSearching,
        isDirty: notes.isDirty,
        isSaving: notes.isSaving,
        canGoBack: noteHistory.index > 0,
        canGoForward: noteHistory.index >= 0 && noteHistory.index < noteHistory.ids.length - 1,
        isSettingsOpen: settingsOpen,
        onQueryChange: setQuery,
        onSelectResult: (id) => {
          setQuery("");
          setCollection({ type: "all" });
          selectNote(id);
        },
        onSave: save,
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
      {settingsOpen ? (
        <BackupSettings onPrepareOperation={notes.saveCurrent} onRestored={restoreCompleted} />
      ) : (
        <>
          <div className="collection-heading">
            <div><span className="eyebrow">ESPAÇO DE TRABALHO</span><h2>{activeTitle}</h2></div>
            <span className="collection-count">{visibleNotes.length} {visibleNotes.length === 1 ? "nota" : "notas"}</span>
          </div>
          {notes.isLoading && !notes.selectedNote ? (
            <div className="loading-state">Carregando dados locais...</div>
          ) : (
            <Editor
              note={notes.selectedNote}
              notes={notes.notes}
              folders={folders.folders}
              projects={projects.projects}
              tags={tags.tags}
              isDirty={notes.isDirty}
              isSaving={notes.isSaving}
              onChange={notes.updateDraft}
              onSave={save}
              onToggleFavorite={() => {
                if (notes.selectedNote) void run(() => notes.setFavorite(notes.selectedNote!.id, !notes.selectedNote!.is_favorite));
              }}
              onDeleteNote={() => {
                if (notes.selectedNote) deleteSelectedNote(notes.selectedNote);
              }}
              onNavigateNote={navigateToNote}
              onAddProject={(projectId, noteId) => projects.addNote(projectId, noteId)}
              onRemoveProject={(projectId, noteId) => projects.removeNote(projectId, noteId)}
              onAddTag={(noteId, tagId) => tags.addToNote(noteId, tagId)}
              onRemoveTag={(noteId, tagId) => tags.removeFromNote(noteId, tagId)}
            />
          )}
        </>
      )}
    </MainLayout>
  );
}

export default App;
