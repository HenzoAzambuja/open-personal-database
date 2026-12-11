import { useCallback, useEffect, useRef, useState } from "react";
import { noteService } from "../services/noteService";
import type { Note } from "../types/models";

export function useNotes() {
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
  const saveInFlightRef = useRef<Promise<void> | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await noteService.list();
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

  const saveCurrent = useCallback(async (): Promise<void> => {
    if (saveInFlightRef.current) {
      await saveInFlightRef.current;
      if (dirtyRef.current) await saveCurrent();
      return;
    }
    const snapshot = draftRef.current;
    if (!snapshot || !dirtyRef.current) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const version = versionRef.current;
    setIsSaving(true);
    const operation = (async () => {
      try {
        const saved = await noteService.update(snapshot);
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
      } catch (reason) {
        setError(`Não foi possível salvar a nota: ${String(reason)}`);
        throw reason;
      } finally {
        setIsSaving(false);
      }
    })();
    saveInFlightRef.current = operation;
    try {
      await operation;
    } finally {
      saveInFlightRef.current = null;
    }
    if (dirtyRef.current && draftRef.current?.id === snapshot.id) {
      await saveCurrent();
    }
  }, []);

  useEffect(() => {
    if (!selectedNote || !isDirty) return;
    timerRef.current = window.setTimeout(() => {
      void saveCurrent().catch(() => undefined);
    }, 650);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [selectedNote, isDirty, saveCurrent]);

  const selectNote = useCallback(
    async (id: string) => {
      if (draftRef.current?.id === id) return;
      await saveCurrent();
      setIsLoading(true);
      try {
        const note = await noteService.get(id);
        draftRef.current = note;
        versionRef.current += 1;
        dirtyRef.current = false;
        setSelectedNote(note);
        setIsDirty(false);
        setError(null);
      } catch (reason) {
        setError(`Não foi possível abrir a nota: ${String(reason)}`);
        throw reason;
      } finally {
        setIsLoading(false);
      }
    },
    [saveCurrent],
  );

  const createNote = useCallback(
    async (folderId: string | null = null, title = "Nova nota") => {
      await saveCurrent();
      const note = await noteService.create(title, "", folderId);
      setNotes((current) => [note, ...current]);
      draftRef.current = note;
      versionRef.current += 1;
      dirtyRef.current = false;
      setSelectedNote(note);
      setIsDirty(false);
      setError(null);
      return note;
    },
    [saveCurrent],
  );

  const updateDraft = useCallback((patch: Partial<Pick<Note, "title" | "content" | "folder_id">>) => {
    const current = draftRef.current;
    if (!current) return;
    const updated = { ...current, ...patch };
    draftRef.current = updated;
    versionRef.current += 1;
    dirtyRef.current = true;
    setSelectedNote(updated);
    setIsDirty(true);
  }, []);

  const deleteNote = useCallback(
    async (id: string) => {
      if (draftRef.current?.id === id) await saveCurrent();
      await noteService.delete(id);
      setNotes((current) => current.filter((note) => note.id !== id));
      if (draftRef.current?.id === id) {
        draftRef.current = null;
        dirtyRef.current = false;
        versionRef.current += 1;
        setSelectedNote(null);
        setIsDirty(false);
      }
    },
    [saveCurrent],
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
