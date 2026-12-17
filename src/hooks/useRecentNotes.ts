import { useCallback, useRef, useState } from "react";
import { noteService } from "../services/noteService";
import type { Note } from "../types/models";

export function useRecentNotes() {
  const [recentNotes, setRecentNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const loadingRequestIdRef = useRef<number | null>(null);

  const fetchRecentNotes = useCallback(async (silent: boolean) => {
    const requestId = ++requestIdRef.current;
    if (!silent) {
      setIsLoading(true);
      loadingRequestIdRef.current = requestId;
    }
    try {
      const result = await noteService.recent();
      if (requestId === requestIdRef.current) {
        setRecentNotes(result);
        setError(null);
      }
    } catch (reason) {
      if (requestId === requestIdRef.current) {
        setError(`Falha ao carregar notas recentes: ${String(reason)}`);
      }
      throw reason;
    } finally {
      if (!silent && loadingRequestIdRef.current === requestId) {
        setIsLoading(false);
        loadingRequestIdRef.current = null;
      }
    }
  }, []);

  const refresh = useCallback(() => fetchRecentNotes(false), [fetchRecentNotes]);
  const refreshSilent = useCallback(() => fetchRecentNotes(true), [fetchRecentNotes]);

  return { recentNotes, isLoading, error, refresh, refreshSilent };
}
