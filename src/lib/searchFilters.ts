import type { SearchFilters } from "../types/models";

export const EMPTY_SEARCH_FILTERS: SearchFilters = {
  folderId: null,
  favoriteOnly: false,
  tagId: null,
  updatedAfter: null,
  updatedBefore: null,
  projectStatus: null,
  projectId: null,
  taskStatus: null,
  taskPriority: null,
  dueAfter: null,
  dueBefore: null,
  overdueOnly: false,
};
