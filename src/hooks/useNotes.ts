import { useCallback, useEffect, useRef, useState } from "react";
import { noteService } from "../services/noteService";
import type { Note } from "../types/models";

export interface UseNotesOptions {
  onRecentNotesChanged?: () => void;
}

interface SaveOutcome {
  pendingNotification: boolean;
}

export function useNotes({ onRecentNotesChanged }: UseNotesOptions = {}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef<Note | null>(null);
  const dirtyRef = useRef(false);
  const versionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef<Promise<SaveOutcome> | null>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const onRecentNotesChangedRef = useRef(onRecentNotesChanged);
  onRecentNotesChangedRef.current = onRecentNotesChanged;

  const notifyRecentNotesChanged = useCallback(() => {
    onRecentNotesChangedRef.current?.();
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await noteService.list();
      notesRef.current = result;
      setNotes(result);
      setError(null);
    } catch (reason) {
      setError(`Não foi possível carregar as notas: ${String(reason)}`);
      throw reason;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const resetAfterRestore = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    draftRef.current = null;
    dirtyRef.current = false;
    versionRef.current += 1;
    setSelectedNote(null);
    setIsDirty(false);
    setError(null);
    await reload();
  }, [reload]);

  useEffect(() => {
    void reload().catch(() => undefined);
  }, [reload]);

  const saveCurrentInternal = useCallback(async (notifyTitleChange: boolean): Promise<SaveOutcome> => {
    if (saveInFlightRef.current) {
      const inFlight = await saveInFlightRef.current;
      const inheritedPending = !notifyTitleChange && inFlight.pendingNotification;
      if (!dirtyRef.current) {
        return { pendingNotification: inheritedPending };
      }
      const next = await saveCurrentInternal(notifyTitleChange);
      return {
        pendingNotification: inheritedPending || next.pendingNotification,
      };
    }
    const snapshot = draftRef.current;
    if (!snapshot || !dirtyRef.current) {
      return { pendingNotification: false };
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const version = versionRef.current;
    const previousTitle = notesRef.current.find((note) => note.id === snapshot.id)?.title;
    const titleChanged = previousTitle !== undefined && previousTitle !== snapshot.title;
    setIsSaving(true);
    const operation = (async (): Promise<SaveOutcome> => {
      try {
        const saved = await noteService.update(snapshot);
        notesRef.current = notesRef.current.map((note) => (note.id === saved.id ? saved : note));
        setNotes((current) =>
          current.map((note) => (note.id === saved.id ? saved : note)),
        );
        if (draftRef.current?.id === saved.id && versionRef.current === version) {
          draftRef.current = saved;
          setSelectedNote(saved);
          dirtyRef.current = false;
          setIsDirty(false);
          setError(null);
        }
        if (notifyTitleChange && titleChanged) {
          notifyRecentNotesChanged();
          return { pendingNotification: false };
        }
        return { pendingNotification: titleChanged && !notifyTitleChange };
      } catch (reason) {
        setError(`Não foi possível salvar a nota: ${String(reason)}`);
        throw reason;
      } finally {
        setIsSaving(false);
      }
    })();
    saveInFlightRef.current = operation;
    let outcome: SaveOutcome;
    try {
      outcome = await operation;
    } finally {
      saveInFlightRef.current = null;
    }
    if (dirtyRef.current && draftRef.current?.id === snapshot.id) {
      const next = await saveCurrentInternal(notifyTitleChange);
      return { pendingNotification: outcome.pendingNotification || next.pendingNotification };
    }
    return outcome;
  }, [notifyRecentNotesChanged]);

  const saveCurrent = useCallback(async (): Promise<void> => {
    await saveCurrentInternal(true);
  }, [saveCurrentInternal]);

  const selectNote = useCallback(
    async (id: string) => {
      if (draftRef.current?.id === id) return;
      let pendingTitleNotification = false;
      try {
        const saveOutcome = await saveCurrentInternal(false);
        pendingTitleNotification = saveOutcome.pendingNotification;
        setIsLoading(true);
        const note = await noteService.get(id);
        draftRef.current = note;
        versionRef.current += 1;
        dirtyRef.current = false;
        setSelectedNote(note);
        setIsDirty(false);
        setError(null);
        notifyRecentNotesChanged();
      } catch (reason) {
        if (pendingTitleNotification) notifyRecentNotesChanged();
        setError(`Não foi possível abrir a nota: ${String(reason)}`);
        throw reason;
      } finally {
        setIsLoading(false);
      }
    },
    [notifyRecentNotesChanged, saveCurrentInternal],
  );

  const createNote = useCallback(
    async (folderId: string | null = null, title = "Nova nota", content = "") => {
      let pendingTitleNotification = false;
      try {
        const saveOutcome = await saveCurrentInternal(false);
        pendingTitleNotification = saveOutcome.pendingNotification;
        const note = await noteService.create(title, content, folderId);
        notesRef.current = [note, ...notesRef.current];
        setNotes((current) => [note, ...current]);
        draftRef.current = note;
        versionRef.current += 1;
        dirtyRef.current = false;
        setSelectedNote(note);
        setIsDirty(false);
        setError(null);
        notifyRecentNotesChanged();
        return note;
      } catch (reason) {
        if (pendingTitleNotification) notifyRecentNotesChanged();
        throw reason;
      }
    },
    [notifyRecentNotesChanged, saveCurrentInternal],
  );

  const updateDraft = useCallback((patch: Partial<Pick<Note, "title" | "content" | "folder_id">>) => {
    const current = draftRef.current;
    if (!current) return;
    const updated = { ...current, ...patch };
    draftRef.current = updated;
    versionRef.current += 1;
    dirtyRef.current = true;
    setIsDirty(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void saveCurrent().catch(() => undefined);
    }, 650);
  }, [saveCurrent]);

  const deleteNote = useCallback(
    async (id: string) => {
      let pendingTitleNotification = false;
      try {
        if (draftRef.current?.id === id) {
          const saveOutcome = await saveCurrentInternal(false);
          pendingTitleNotification = saveOutcome.pendingNotification;
        }
        await noteService.delete(id);
        notesRef.current = notesRef.current.filter((note) => note.id !== id);
        setNotes((current) => current.filter((note) => note.id !== id));
        if (draftRef.current?.id === id) {
          draftRef.current = null;
          dirtyRef.current = false;
          versionRef.current += 1;
          setSelectedNote(null);
          setIsDirty(false);
        }
        notifyRecentNotesChanged();
      } catch (reason) {
        if (pendingTitleNotification) notifyRecentNotesChanged();
        throw reason;
      }
    },
    [notifyRecentNotesChanged, saveCurrentInternal],
  );

  const setFavorite = useCallback(async (id: string, favorite: boolean) => {
    await noteService.setFavorite(id, favorite);
    setNotes((current) =>
      current.map((note) => (note.id === id ? { ...note, is_favorite: favorite } : note)),
    );
    if (draftRef.current?.id === id) {
      const updated = { ...draftRef.current, is_favorite: favorite };
      draftRef.current = updated;
      setSelectedNote(updated);
    }
  }, []);

  const dismissError = useCallback(() => setError(null), []);

  return {
    notes,
    selectedNote,
    isDirty,
    isSaving,
    isLoading,
    error,
    reload,
    resetAfterRestore,
    selectNote,
    createNote,
    updateDraft,
    saveCurrent,
    deleteNote,
    setFavorite,
    dismissError,
  };
}
