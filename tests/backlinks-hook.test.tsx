import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    {state.error && <p role="alert">{state.error}</p>}
    <button onClick={state.refresh}>Atualizar</button>
  </>;
}

describe("useBacklinks", () => {
  it("loads, deduplicates, refreshes after note changes, and clears deleted references", async () => {
    const source = createNote("source");
    const target = createNote("target");
    backlinksMock.mockResolvedValueOnce([source, target, source]).mockResolvedValueOnce([source]);
    const { rerender } = render(<BacklinksHarness noteId="target" savedNotes={[source, target]} />);
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source,target"));
    rerender(<BacklinksHarness noteId="target" savedNotes={[source]} />);
    await waitFor(() => expect(backlinksMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByLabelText("Backlinks").textContent).toBe("source"));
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
});
