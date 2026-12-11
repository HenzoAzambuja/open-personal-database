import { invoke } from "@tauri-apps/api/core";
import type { SearchFilters, SearchPage } from "../types/models";

export const searchService = {
  search: (query: string, filters: SearchFilters, offset: number) =>
    invoke<SearchPage>("search_all", {
      request: { query, ...filters, limit: 30, offset },
    }),
};
