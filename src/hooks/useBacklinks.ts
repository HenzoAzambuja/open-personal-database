import { useCallback, useEffect, useRef, useState } from "react";
import { noteService } from "../services/noteService";
import type { Note } from "../types/models";

export function useBacklinks(noteId: string | null, _savedNotes: Note[]) {
  const [backlinks, setBacklinks] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const previousNoteIdRef = useRef(noteId);
  const hasLoadedRef = useRef(false);
  const refresh = useCallback(() => {
    setRefreshVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!noteId) {
      hasLoadedRef.current = false;
      setBacklinks([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    let active = true;
    const delay = previousNoteIdRef.current === noteId ? 120 : 0;
    previousNoteIdRef.current = noteId;
    const timeout = window.setTimeout(() => {
      const isFirstLoad = !hasLoadedRef.current;
      setError(null);
      if (isFirstLoad) {
        setBacklinks([]);
        setIsLoading(true);
      }
      void noteService.backlinks(noteId).then((result) => {
        if (!active) return;
        setBacklinks([...new Map(result.map((note) => [note.id, note])).values()]);
        hasLoadedRef.current = true;
      }).catch((reason: unknown) => {
        if (active) setError(`Falha ao carregar backlinks: ${String(reason)}`);
      }).finally(() => {
        if (active && isFirstLoad) setIsLoading(false);
      });
    }, delay);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [noteId, refreshVersion]);

  return { backlinks, isLoading, error, refresh };
}
