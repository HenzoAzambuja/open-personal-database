import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRecentNotes } from "../src/hooks/useRecentNotes";
import { noteService } from "../src/services/noteService";
import type { Note } from "../src/types/models";

vi.mock("../src/services/noteService", () => ({
  noteService: { recent: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function createNote(id: string): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id}`,
    content: "",
    is_favorite: false,
    created_at: "2025-01-01 10:00:00",
    updated_at: "2025-01-01 10:00:00",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function RecentHarness() {
  const recent = useRecentNotes();
  return (
    <>
      <output aria-label="Recentes">{recent.recentNotes.map((note) => note.id).join(",")}</output>
      <output aria-label="Carregando">{recent.isLoading ? "sim" : "não"}</output>
      {recent.error && <p role="alert">{recent.error}</p>}
      <button onClick={() => void recent.refresh().catch(() => undefined)}>Atualizar</button>
      <button onClick={() => void recent.refreshSilent().catch(() => undefined)}>
        Atualizar silencioso
      </button>
    </>
  );
}

describe("useRecentNotes", () => {
  it("refresh loads the list with loading state and clears it afterwards", async () => {
    const pending = deferred<Note[]>();
    vi.mocked(noteService.recent).mockReturnValueOnce(pending.promise);
    render(<RecentHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("sim"));

    pending.resolve([createNote("a")]);

    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("a"));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");
  });

  it("refreshSilent updates the list and clears errors without toggling loading", async () => {
    vi.mocked(noteService.recent).mockResolvedValueOnce([createNote("a")]);
    render(<RecentHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("a"));

    vi.mocked(noteService.recent).mockRejectedValueOnce(new Error("falha silenciosa"));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Falha ao carregar notas recentes: Error: falha silenciosa",
      ),
    );
    expect(screen.getByLabelText("Recentes").textContent).toBe("a");
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    const pending = deferred<Note[]>();
    vi.mocked(noteService.recent).mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");
    expect(screen.getByLabelText("Recentes").textContent).toBe("a");

    pending.resolve([createNote("a"), createNote("b")]);
    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("a,b"));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("discards stale responses across silent and conventional refreshes", async () => {
    const firstSilent = deferred<Note[]>();
    const secondSilent = deferred<Note[]>();
    vi.mocked(noteService.recent)
      .mockReturnValueOnce(firstSilent.promise)
      .mockReturnValueOnce(secondSilent.promise);
    render(<RecentHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));

    secondSilent.resolve([createNote("b")]);
    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("b"));

    firstSilent.resolve([createNote("a")]);
    await waitFor(() => expect(vi.mocked(noteService.recent)).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Recentes").textContent).toBe("b");
  });

  it("ends loading when a refresh is followed by a silent refresh", async () => {
    const conventional = deferred<Note[]>();
    const silent = deferred<Note[]>();
    vi.mocked(noteService.recent)
      .mockReturnValueOnce(conventional.promise)
      .mockReturnValueOnce(silent.promise);
    render(<RecentHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("sim"));

    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));
    await waitFor(() => expect(vi.mocked(noteService.recent)).toHaveBeenCalledTimes(2));

    silent.resolve([createNote("b")]);
    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("b"));

    conventional.resolve([createNote("a")]);
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("não"));
    expect(screen.getByLabelText("Recentes").textContent).toBe("b");
  });

  it("ends loading when a silent refresh is followed by a refresh", async () => {
    const silent = deferred<Note[]>();
    const conventional = deferred<Note[]>();
    vi.mocked(noteService.recent)
      .mockReturnValueOnce(silent.promise)
      .mockReturnValueOnce(conventional.promise);
    render(<RecentHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.getByLabelText("Carregando").textContent).toBe("sim"));

    conventional.resolve([createNote("c")]);
    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("c"));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    silent.resolve([createNote("s")]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText("Recentes").textContent).toBe("c");
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");
  });

  it("ends loading only with the last of two concurrent refreshes", async () => {
    const first = deferred<Note[]>();
    const second = deferred<Note[]>();
    vi.mocked(noteService.recent)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    render(<RecentHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(vi.mocked(noteService.recent)).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Carregando").textContent).toBe("sim");

    first.resolve([createNote("a")]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText("Recentes").textContent).toBe("");
    expect(screen.getByLabelText("Carregando").textContent).toBe("sim");

    second.resolve([createNote("b")]);
    await waitFor(() => expect(screen.getByLabelText("Recentes").textContent).toBe("b"));
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");
  });

  it("ends loading and reports the error when a refresh fails after a silent refresh", async () => {
    const silent = deferred<Note[]>();
    vi.mocked(noteService.recent)
      .mockReturnValueOnce(silent.promise)
      .mockRejectedValueOnce(new Error("falha de rede"));
    render(<RecentHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar silencioso" }));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Falha ao carregar notas recentes: Error: falha de rede",
      ),
    );
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");

    silent.resolve([createNote("s")]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText("Recentes").textContent).toBe("");
    expect(screen.getByLabelText("Carregando").textContent).toBe("não");
    expect(screen.getByRole("alert").textContent).toContain("falha de rede");
  });
});
