import { useEffect, useState } from "react";
import { noteService } from "../services/noteService";
import type { Note } from "../types/models";

export function useSearch(query: string) {
  const [results, setResults] = useState<Note[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsSearching(false);
      setError(null);
      return;
    }
    let active = true;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void noteService.search(trimmed).then((notes) => {
        if (active) {
          setResults(notes);
          setError(null);
        }
      }).catch((reason: unknown) => {
        if (active) setError(`Falha na busca: ${String(reason)}`);
      }).finally(() => {
        if (active) setIsSearching(false);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  return { results, isSearching, error };
}
