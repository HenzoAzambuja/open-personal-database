import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "../src/components/layout/Header";
import { useSearch } from "../src/hooks/useSearch";
import { searchService } from "../src/services/searchService";
import type { SearchFilters, SearchResult } from "../src/types/models";

vi.mock("../src/services/searchService", () => ({
  searchService: { search: vi.fn() },
}));

afterEach(cleanup);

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

  it("displays and opens global search results for notes without a folder", () => {
    const standaloneNoteResult: SearchResult = {
      entityType: "note",
      entityId: "standalone-note",
      title: "Nota independente",
      snippet: "Conteúdo sem pasta",
      folderId: null,
      folderName: null,
      updatedAt: "2026-01-01T00:00:00Z",
      isFavorite: false,
      description: null,
      status: null,
      projectId: null,
      projectName: null,
      priority: null,
      dueDate: null,
      isOverdue: null,
      color: null,
      rank: 0,
    };
    const onSelectResult = vi.fn();

    render(
      <Header
        query="independente"
        results={[standaloneNoteResult]}
        totalResults={1}
        hasMore={false}
        isSearching={false}
        isDirty={false}
        isSaving={false}
        canGoBack={false}
        canGoForward={false}
        isSettingsOpen={false}
        filters={filters}
        folders={[]}
        projects={[]}
        tags={[]}
        onQueryChange={vi.fn()}
        onFiltersChange={vi.fn()}
        onLoadMore={vi.fn()}
        onSelectResult={onSelectResult}
        onSave={vi.fn()}
        searchInputRef={createRef<HTMLInputElement>()}
        onGoBack={vi.fn()}
        onGoForward={vi.fn()}
        onToggleSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Nota independente/ }));

    expect(onSelectResult).toHaveBeenCalledWith(standaloneNoteResult);
  });
});
