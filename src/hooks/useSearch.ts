import { useCallback, useEffect, useState } from "react";
import { searchService } from "../services/searchService";
import type { SearchFilters, SearchResult } from "../types/models";

const PAGE_SIZE = 30;

export function useSearch(query: string, filters: SearchFilters) {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const filterKey = JSON.stringify(filters);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => setOffset(0), [query, filterKey]);

  useEffect(() => {
    if (!query.trim() && !Object.values(JSON.parse(filterKey) as SearchFilters).some(Boolean)) {
      setResults([]);
      setTotal(0);
      setIsSearching(false);
      setError(null);
      return;
    }
    let active = true;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void searchService.search(query.trim(), JSON.parse(filterKey) as SearchFilters, offset)
        .then((page) => {
          if (!active) return;
          setResults((current) => offset === 0 ? page.items : [...current, ...page.items]);
          setTotal(page.total);
          setError(null);
        })
        .catch((reason: unknown) => {
          if (active) setError(`Falha na busca: ${String(reason)}`);
        })
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, filterKey, offset, revision]);

  return {
    results,
    total,
    offset,
    isSearching,
    error,
    refresh,
    hasMore: offset + PAGE_SIZE < total,
    loadMore: () => setOffset((current) => current + PAGE_SIZE),
  };
}
