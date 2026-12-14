import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCollection } from "../src/hooks/useCollection";
import type { Note } from "../src/types/models";

const { inProjectMock, withTagMock } = vi.hoisted(() => ({
  inProjectMock: vi.fn(),
  withTagMock: vi.fn(),
}));
vi.mock("../src/services/noteService", () => ({
  noteService: { inProject: inProjectMock, withTag: withTagMock },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type HookOptions = Parameters<typeof useCollection>[0];

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id}`,
    content: "",
    is_favorite: false,
    created_at: "2025-01-01 10:00:00",
    updated_at: "2025-01-01 10:00:00",
    ...overrides,
  };
}

function CollectionHarness(props: HookOptions) {
  const state = useCollection(props);
  const selected =
    state.collection.type === "folder" ||
    state.collection.type === "project" ||
    state.collection.type === "tag"
      ? `${state.collection.type}:${state.collection.id}`
      : state.collection.type;
  return (
    <>
      <output aria-label="Coleção">{selected}</output>
      <output aria-label="Visíveis">{state.visibleNotes.map((note) => note.id).join(",")}</output>
      {state.collectionError && <p role="alert">{state.collectionError}</p>}
      <button onClick={() => state.selectCollection({ type: "dashboard" })}>Dashboard</button>
      <button onClick={() => state.selectCollection({ type: "home" })}>Início</button>
      <button onClick={() => state.selectCollection({ type: "project", id: "proj-1" })}>
        Projeto
      </button>
      <button onClick={() => state.selectCollection({ type: "tag", id: "tag-1" })}>Tag</button>
      <button onClick={() => state.selectCollection({ type: "favorites" })}>Favoritas</button>
      <button onClick={() => state.selectCollection({ type: "folder", id: "folder-1" })}>
        Pasta
      </button>
    </>
  );
}

function baseOptions(overrides: Partial<HookOptions> = {}): HookOptions {
  return {
    notes: [],
    isLoading: false,
    isDirty: false,
    saveCurrent: vi.fn(async () => undefined),
    refreshDashboard: vi.fn(async () => undefined),
    closeSettings: vi.fn(),
    ...overrides,
  };
}

describe("useCollection", () => {
  it("saves the unsaved note and refreshes the dashboard when switching to dashboard", async () => {
    const options = baseOptions({ isDirty: true });
    const { rerender } = render(<CollectionHarness {...options} />);

    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));

    expect(options.closeSettings).toHaveBeenCalledTimes(1);
    expect(options.saveCurrent).toHaveBeenCalledTimes(1);
    expect(options.refreshDashboard).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByLabelText("Coleção").textContent).toBe("dashboard"));

    rerender(<CollectionHarness {...options} isDirty={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Início" }));

    expect(options.saveCurrent).toHaveBeenCalledTimes(1);
    expect(options.refreshDashboard).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByLabelText("Coleção").textContent).toBe("home"));
  });

  it("loads project notes and derives visible notes from the loaded notes while loading", async () => {
    const currentA = createNote("a", { title: "Atualizada" });
    const staleA = createNote("a", { title: "Antiga" });
    const noteC = createNote("c");
    inProjectMock.mockResolvedValue([staleA, noteC]);
    const options = baseOptions({ notes: [currentA], isLoading: false });
    const { rerender } = render(<CollectionHarness {...options} />);

    fireEvent.click(screen.getByRole("button", { name: "Projeto" }));

    await waitFor(() => expect(inProjectMock).toHaveBeenCalledWith("proj-1"));
    await waitFor(() => expect(screen.getByLabelText("Visíveis").textContent).toBe("a"));

    rerender(<CollectionHarness {...options} isLoading />);
    await waitFor(() => expect(screen.getByLabelText("Visíveis").textContent).toBe("a,c"));
  });

  it("derives favorites and folder notes and reports tag loading errors", async () => {
    const favorite = createNote("fav", { is_favorite: true, folder_id: "folder-1" });
    const plain = createNote("plain", { folder_id: "folder-2" });
    withTagMock.mockRejectedValue(new Error("IPC indisponível"));
    render(<CollectionHarness {...baseOptions({ notes: [favorite, plain] })} />);

    fireEvent.click(screen.getByRole("button", { name: "Favoritas" }));
    await waitFor(() => expect(screen.getByLabelText("Visíveis").textContent).toBe("fav"));

    fireEvent.click(screen.getByRole("button", { name: "Pasta" }));
    await waitFor(() => expect(screen.getByLabelText("Visíveis").textContent).toBe("fav"));

    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Falha ao carregar notas da tag: Error: IPC indisponível",
      ),
    );
  });
});
