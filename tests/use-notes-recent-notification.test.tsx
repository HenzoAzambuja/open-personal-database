import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNotes } from "../src/hooks/useNotes";
import type { Note } from "../src/types/models";

const { listMock, getMock, createMock, updateMock, deleteMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  getMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("../src/services/noteService", () => ({
  noteService: {
    list: listMock,
    get: getMock,
    create: createMock,
    update: updateMock,
    delete: deleteMock,
  },
}));

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id.toUpperCase()}`,
    content: "",
    is_favorite: false,
    created_at: "2026-01-01 10:00:00",
    updated_at: "2026-01-01 10:00:00",
    ...overrides,
  };
}

const noteA = createNote("a");
const noteB = createNote("b");

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  listMock.mockResolvedValue([noteA, noteB]);
  getMock.mockImplementation(async (id: string) => {
    const note = [noteA, noteB].find((candidate) => candidate.id === id);
    if (!note) throw new Error(`nota ${id} não encontrada`);
    return note;
  });
  createMock.mockImplementation(async (title: string, content: string, folderId: string | null) => ({
    ...createNote("created-1", { title, content, folder_id: folderId }),
  }));
  updateMock.mockImplementation(async (note: Note) => ({
    ...note,
    updated_at: "2026-01-02 10:00:00",
  }));
  deleteMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function setup() {
  const onRecentNotesChanged = vi.fn();
  const { result } = renderHook(() => useNotes({ onRecentNotesChanged }));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await act(async () => {
    await result.current.selectNote(noteA.id);
  });
  expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
  onRecentNotesChanged.mockClear();
  return { result, onRecentNotesChanged };
}

describe("useNotes recent-notes notifications", () => {
  it("notifies only when a saved title changes", async () => {
    const { result, onRecentNotesChanged } = await setup();

    act(() => result.current.updateDraft({ content: "novo conteúdo" }));
    await act(async () => {
      await result.current.saveCurrent();
    });
    expect(updateMock).toHaveBeenLastCalledWith(expect.objectContaining({ content: "novo conteúdo" }));
    expect(onRecentNotesChanged).not.toHaveBeenCalled();

    act(() => result.current.updateDraft({ title: "Nota A renomeada" }));
    await act(async () => {
      await result.current.saveCurrent();
    });
    expect(updateMock).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Nota A renomeada" }));
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.saveCurrent();
    });
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
  });

  it("applies the same title rule to the autosave timer", async () => {
    const { result, onRecentNotesChanged } = await setup();
    vi.useFakeTimers();

    act(() => result.current.updateDraft({ content: "conteúdo autosave" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(onRecentNotesChanged).not.toHaveBeenCalled();

    act(() => result.current.updateDraft({ title: "Título autosave" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
  });

  it("notifies once when a composite operation also saves a dirty title", async () => {
    const { result, onRecentNotesChanged } = await setup();

    act(() => result.current.updateDraft({ title: "Título antes de criar" }));
    await act(async () => {
      await result.current.createNote();
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
    expect(result.current.selectedNote?.id).toBe("created-1");

    onRecentNotesChanged.mockClear();
    act(() => result.current.updateDraft({ title: "Título antes de excluir" }));
    await act(async () => {
      await result.current.deleteNote("created-1");
    });
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(deleteMock).toHaveBeenCalledWith("created-1");
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
    expect(result.current.selectedNote).toBeNull();
  });

  it("does not notify for a no-op selection or a failed create", async () => {
    const { result, onRecentNotesChanged } = await setup();

    await act(async () => {
      await result.current.selectNote(noteA.id);
    });
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(onRecentNotesChanged).not.toHaveBeenCalled();

    createMock.mockRejectedValueOnce(new Error("falha ao criar"));
    await act(async () => {
      await expect(result.current.createNote()).rejects.toThrow("falha ao criar");
    });
    expect(onRecentNotesChanged).not.toHaveBeenCalled();
  });

  it("notifies once when a composite operation fails after saving a title", async () => {
    const { result, onRecentNotesChanged } = await setup();

    act(() => result.current.updateDraft({ title: "Título persistido" }));
    getMock.mockRejectedValueOnce(new Error("falha ao abrir"));
    await act(async () => {
      await expect(result.current.selectNote(noteB.id)).rejects.toThrow("falha ao abrir");
    });

    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
  });

  it("notifies once when opening a different note", async () => {
    const { result, onRecentNotesChanged } = await setup();

    await act(async () => {
      await result.current.selectNote(noteB.id);
    });

    expect(getMock).toHaveBeenCalledTimes(2);
    expect(result.current.selectedNote?.id).toBe(noteB.id);
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
  });

  it("does not notify from a public save that joins an in-flight composite save", async () => {
    const { result, onRecentNotesChanged } = await setup();
    const updatePending = deferred<Note>();
    const getPending = deferred<Note>();
    updateMock.mockReturnValueOnce(updatePending.promise);
    getMock.mockReturnValueOnce(getPending.promise);

    act(() => result.current.updateDraft({ title: "Título em voo" }));
    let selectPromise!: Promise<void>;
    act(() => {
      selectPromise = result.current.selectNote(noteB.id);
    });
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));

    let savePromise!: Promise<void>;
    act(() => {
      savePromise = result.current.saveCurrent();
    });
    updatePending.resolve({ ...noteA, title: "Título em voo", updated_at: "2026-01-02 10:00:00" });
    await act(async () => {
      await savePromise;
    });
    expect(onRecentNotesChanged).not.toHaveBeenCalled();

    getPending.resolve(noteB);
    await act(async () => {
      await selectPromise;
    });
    expect(result.current.selectedNote?.id).toBe(noteB.id);
    expect(onRecentNotesChanged).toHaveBeenCalledTimes(1);
  });
});
