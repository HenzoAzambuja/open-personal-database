import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBacklinks } from "../src/hooks/useBacklinks";
import type { Note } from "../src/types/models";

const { backlinksMock } = vi.hoisted(() => ({ backlinksMock: vi.fn() }));
vi.mock("../src/services/noteService", () => ({ noteService: { backlinks: backlinksMock } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function createNote(id: string): Note {
  return {
    id, folder_id: null, title: `Nota ${id}`, content: "", is_favorite: false,
    created_at: "2025-01-01 10:00:00", updated_at: "2025-01-01 10:00:00",
  };
}

function BacklinksHarness({ noteId, savedNotes }: { noteId: string | null; savedNotes: Note[] }) {
  const state = useBacklinks(noteId, savedNotes);
  return <>
    <output aria-label="Backlinks">{state.backlinks.map((note) => note.id).join(",")}</output>
    <output aria-label="Carregando">{state.isLoading ? "sim" : "não"}</output>
    {state.error && <p role="alert">{state.error}</p>}
    <button onClick={state.refresh}>Atualizar</button>
  </>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("useBacklinks", () => {
  it("loads, deduplicates, ignores saved-note changes, refreshes on request, and clears on note change", async () => {
    const source = createNote("source");
    const target = createNote("target");
    backlinksMock
      .mockResolvedValueOnce([source, target, source])
      .mockResolvedValueOnce([source])
      .mockResolvedValueOnce([target]);
    const { rerender } = render(<BacklinksHarness noteId="target" savedNotes={[source, target]} />);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source,target"));

    rerender(<BacklinksHarness noteId="target" savedNotes={[source]} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(backlinksMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Backlinks").textContent).toBe("source,target");

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source"));

    rerender(<BacklinksHarness noteId="source" savedNotes={[source, target]} />);
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("target"));

    rerender(<BacklinksHarness noteId={null} savedNotes={[source]} />);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe(""));
  });

  it("refreshes on request and reports lookup errors", async () => {
    backlinksMock.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("IPC indisponível"));
    render(<BacklinksHarness noteId="target" savedNotes={[]} />);
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("IPC indisponível"));
  });

  it("shows loading on the first load and again after the note is cleared", async () => {
    const firstLoad = deferred<Note[]>();
    backlinksMock.mockReturnValueOnce(firstLoad.promise);
    const { rerender } = render(<BacklinksHarness noteId="target" savedNotes={[]} />);

    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("sim"));
    firstLoad.resolve([createNote("source")]);
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("não"));
    expect(screen.getByLabelText("Backlinks").textContent).toBe("source");

    rerender(<BacklinksHarness noteId={null} savedNotes={[]} />);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe(""));

    const retry = deferred<Note[]>();
    backlinksMock.mockReturnValueOnce(retry.promise);
    rerender(<BacklinksHarness noteId="target" savedNotes={[]} />);
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("sim"));
    retry.resolve([createNote("source")]);
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("não"));
    expect(screen.getByLabelText("Backlinks").textContent).toBe("source");
  });

  it("keeps previous backlinks without loading on note switch and explicit refresh", async () => {
    const source = createNote("source");
    backlinksMock.mockResolvedValueOnce([source]);
    const { rerender } = render(<BacklinksHarness noteId="target" savedNotes={[source]} />);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source"));

    const switchLoad = deferred<Note[]>();
    backlinksMock.mockReturnValueOnce(switchLoad.promise);
    rerender(<BacklinksHarness noteId="other" savedNotes={[source]} />);
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Backlinks").textContent).toBe("source");
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    switchLoad.resolve([createNote("target")]);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("target"));

    const refreshLoad = deferred<Note[]>();
    backlinksMock.mockReturnValueOnce(refreshLoad.promise);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(3));
    expect(screen.getByLabelText("Backlinks").textContent).toBe("target");
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    refreshLoad.resolve([source]);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source"));
  });

  it("clears the previous error when a new query starts and discards stale responses", async () => {
    backlinksMock.mockRejectedValueOnce(new Error("IPC indisponível"));
    const { rerender } = render(<BacklinksHarness noteId="target" savedNotes={[]} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("IPC indisponível"));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    const retry = deferred<Note[]>();
    backlinksMock.mockReturnValueOnce(retry.promise);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByLabelText("Carregando").textContent).toBe("sim");

    retry.resolve([createNote("source")]);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source"));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    const staleLoad = deferred<Note[]>();
    const currentLoad = deferred<Note[]>();
    backlinksMock.mockReturnValueOnce(staleLoad.promise).mockReturnValueOnce(currentLoad.promise);
    rerender(<BacklinksHarness noteId="other" savedNotes={[]} />);
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(3));
    rerender(<BacklinksHarness noteId="third" savedNotes={[]} />);
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(4));

    currentLoad.resolve([createNote("third-link")]);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("third-link"));

    staleLoad.resolve([createNote("stale-link")]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText("Backlinks").textContent).toBe("third-link");
  });
});
