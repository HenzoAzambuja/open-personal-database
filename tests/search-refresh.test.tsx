import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSearch } from "../src/hooks/useSearch";
import { searchService } from "../src/services/searchService";
import type { SearchFilters } from "../src/types/models";

vi.mock("../src/services/searchService", () => ({
  searchService: { search: vi.fn() },
}));

const filters: SearchFilters = {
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

describe("global search refresh", () => {
  beforeEach(() => {
    vi.mocked(searchService.search).mockResolvedValue({ items: [], total: 0, limit: 30, offset: 0 });
  });

  it("reloads the current query and filters when requested after a data change", async () => {
    const { result } = renderHook(() => useSearch("database", filters));
    await waitFor(() => expect(searchService.search).toHaveBeenCalledTimes(1));

    act(() => result.current.refresh());

    await waitFor(() => expect(searchService.search).toHaveBeenCalledTimes(2));
    expect(searchService.search).toHaveBeenLastCalledWith("database", filters, 0);
  });
});
