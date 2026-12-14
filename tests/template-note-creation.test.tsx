import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotes } from "../src/hooks/useNotes";
import type { Note } from "../src/types/models";

const { listMock, createMock } = vi.hoisted(() => ({ listMock: vi.fn(), createMock: vi.fn() }));
vi.mock("../src/services/noteService", () => ({
  noteService: { list: listMock, create: createMock },
}));

beforeEach(() => {
  listMock.mockResolvedValue([]);
  let sequence = 0;
  createMock.mockImplementation(async (title: string, content: string, folderId: string | null): Promise<Note> => {
    sequence += 1;
    return {
      id: `created-${sequence}`, folder_id: folderId, title, content, is_favorite: false,
      created_at: "2026-01-01", updated_at: "2026-01-01",
    };
  });
});

describe("template note creation", () => {
  it("persists independent note copies with template title, content, and optional folder", async () => {
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let first: Note | undefined;
    let second: Note | undefined;
    await act(async () => {
      first = await result.current.createNote("folder-1", "Estudo", "# Estudo\n\n## Resumo");
      second = await result.current.createNote("folder-1", "Estudo", "# Estudo\n\n## Resumo");
    });

    expect(createMock).toHaveBeenNthCalledWith(1, "Estudo", "# Estudo\n\n## Resumo", "folder-1");
    expect(createMock).toHaveBeenNthCalledWith(2, "Estudo", "# Estudo\n\n## Resumo", "folder-1");
    expect(first?.id).not.toBe(second?.id);
    expect(result.current.notes.map((note) => note.id)).toEqual(["created-2", "created-1"]);
  });
});
