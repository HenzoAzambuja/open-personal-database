import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotes } from "../src/hooks/useNotes";
import { confirmNoteDeletion } from "../src/lib/noteDeletion";
import { noteService } from "../src/services/noteService";
import type { Note } from "../src/types/models";

vi.mock("../src/services/noteService", () => ({
  noteService: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    recent: vi.fn(),
    backlinks: vi.fn(),
    favorites: vi.fn(),
    setFavorite: vi.fn(),
  },
}));

const note: Note = {
  id: "note-1",
  folder_id: null,
  title: "Note 1",
  content: "",
  is_favorite: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("note deletion state", () => {
  beforeEach(() => {
    vi.mocked(noteService.list).mockResolvedValue([note]);
    vi.mocked(noteService.delete).mockReset();
  });

  it("keeps the note visible when the backend deletion fails", async () => {
    vi.mocked(noteService.delete).mockRejectedValue(new Error("disk error"));
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.notes).toEqual([note]));

    let failure: unknown;
    await act(async () => {
      try {
        await result.current.deleteNote(note.id);
      } catch (reason) {
        failure = reason;
      }
    });

    expect(failure).toEqual(new Error("disk error"));
    expect(result.current.notes).toEqual([note]);
  });

  it("requests confirmation using the note title before deletion", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    expect(confirmNoteDeletion(note.title)).toBe(false);
    expect(confirm).toHaveBeenCalledWith('Excluir a nota "Note 1"? Essa ação não pode ser desfeita.');
  });
});
