import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNoteRelations } from "../src/hooks/useNoteRelations";

const { projectIdsMock, tagIdsMock } = vi.hoisted(() => ({
  projectIdsMock: vi.fn(),
  tagIdsMock: vi.fn(),
}));
vi.mock("../src/services/noteService", () => ({
  noteService: { projectIds: projectIdsMock, tagIds: tagIdsMock },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type HookOptions = Parameters<typeof useNoteRelations>[0];

function RelationsHarness(props: Omit<HookOptions, "onError">) {
  const [error, setError] = useState<string | null>(null);
  const relations = useNoteRelations({ ...props, onError: setError });
  return (
    <>
      <output aria-label="Projetos">{relations.projectIds.join(",")}</output>
      <output aria-label="Tags">{relations.tagIds.join(",")}</output>
      {error && <p role="alert">{error}</p>}
      <button onClick={() => void relations.addProject("proj-2")}>Adicionar projeto</button>
      <button onClick={() => void relations.addProject("")}>Adicionar projeto vazio</button>
      <button onClick={() => void relations.addTag("tag-2")}>Adicionar tag</button>
      <button onClick={() => relations.removeProject("proj-1")}>Remover projeto</button>
      <button onClick={() => relations.removeTag("tag-1")}>Remover tag</button>
    </>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("useNoteRelations", () => {
  it("loads relations for the note and clears them when the note is cleared", async () => {
    projectIdsMock.mockResolvedValue(["proj-1"]);
    tagIdsMock.mockResolvedValue(["tag-1"]);
    const options: Omit<HookOptions, "onError"> = {
      noteId: "note-a",
      onAddProject: vi.fn(async () => undefined),
      onRemoveProject: vi.fn(async () => undefined),
      onAddTag: vi.fn(async () => undefined),
      onRemoveTag: vi.fn(async () => undefined),
    };
    const { rerender } = render(<RelationsHarness {...options} />);

    await waitFor(() => expect(screen.getByLabelText("Projetos").textContent).toBe("proj-1"));
    expect(screen.getByLabelText("Tags").textContent).toBe("tag-1");
    expect(projectIdsMock).toHaveBeenCalledWith("note-a");
    expect(tagIdsMock).toHaveBeenCalledWith("note-a");

    rerender(<RelationsHarness {...options} noteId={undefined} />);
    await waitFor(() => expect(screen.getByLabelText("Projetos").textContent).toBe(""));
    expect(screen.getByLabelText("Tags").textContent).toBe("");
    expect(projectIdsMock).toHaveBeenCalledTimes(1);
  });

  it("adds relations without duplicating ids and removes them on success", async () => {
    projectIdsMock.mockResolvedValue(["proj-1"]);
    tagIdsMock.mockResolvedValue(["tag-1"]);
    const onAddProject = vi.fn(async (_projectId: string, _noteId: string) => undefined);
    const onRemoveProject = vi.fn(async (_projectId: string, _noteId: string) => undefined);
    const onAddTag = vi.fn(async (_noteId: string, _tagId: string) => undefined);
    const onRemoveTag = vi.fn(async (_noteId: string, _tagId: string) => undefined);
    render(
      <RelationsHarness
        noteId="note-a"
        onAddProject={onAddProject}
        onRemoveProject={onRemoveProject}
        onAddTag={onAddTag}
        onRemoveTag={onRemoveTag}
      />,
    );
    await waitFor(() => expect(screen.getByLabelText("Projetos").textContent).toBe("proj-1"));

    fireEvent.click(screen.getByRole("button", { name: "Adicionar projeto vazio" }));
    expect(onAddProject).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar projeto" }));
    await waitFor(() => expect(screen.getByLabelText("Projetos").textContent).toBe("proj-1,proj-2"));
    expect(onAddProject).toHaveBeenCalledWith("proj-2", "note-a");

    fireEvent.click(screen.getByRole("button", { name: "Adicionar projeto" }));
    await waitFor(() => expect(onAddProject).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Projetos").textContent).toBe("proj-1,proj-2");

    fireEvent.click(screen.getByRole("button", { name: "Adicionar tag" }));
    await waitFor(() => expect(screen.getByLabelText("Tags").textContent).toBe("tag-1,tag-2"));
    expect(onAddTag).toHaveBeenCalledWith("note-a", "tag-2");

    fireEvent.click(screen.getByRole("button", { name: "Remover projeto" }));
    await waitFor(() => expect(screen.getByLabelText("Projetos").textContent).toBe("proj-2"));
    expect(onRemoveProject).toHaveBeenCalledWith("proj-1", "note-a");

    fireEvent.click(screen.getByRole("button", { name: "Remover tag" }));
    await waitFor(() => expect(screen.getByLabelText("Tags").textContent).toBe("tag-2"));
    expect(onRemoveTag).toHaveBeenCalledWith("note-a", "tag-1");
  });

  it("reports load, association and removal errors without updating ids", async () => {
    projectIdsMock.mockRejectedValueOnce(new Error("falha de carga"));
    tagIdsMock.mockResolvedValueOnce([]);
    const onAddProject = vi.fn(async () => {
      throw new Error("falha ao associar");
    });
    const onRemoveProject = vi.fn(async () => {
      throw new Error("falha ao remover");
    });
    render(
      <RelationsHarness
        noteId="note-a"
        onAddProject={onAddProject}
        onRemoveProject={onRemoveProject}
        onAddTag={vi.fn(async () => undefined)}
        onRemoveTag={vi.fn(async () => undefined)}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Não foi possível carregar relações: Error: falha de carga",
      ),
    );
    expect(screen.getByLabelText("Projetos").textContent).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Adicionar projeto" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Falha ao associar projeto: Error: falha ao associar",
      ),
    );
    expect(screen.getByLabelText("Projetos").textContent).toBe("");

    projectIdsMock.mockResolvedValue(["proj-1"]);
    tagIdsMock.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "Remover projeto" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Error: falha ao remover"),
    );
  });

  it("ignores stale responses after switching notes", async () => {
    const staleProjects = deferred<string[]>();
    const staleTags = deferred<string[]>();
    projectIdsMock
      .mockImplementationOnce(() => staleProjects.promise)
      .mockResolvedValue(["proj-b"]);
    tagIdsMock
      .mockImplementationOnce(() => staleTags.promise)
      .mockResolvedValue(["tag-b"]);
    const options: Omit<HookOptions, "onError"> = {
      noteId: "note-a",
      onAddProject: vi.fn(async () => undefined),
      onRemoveProject: vi.fn(async () => undefined),
      onAddTag: vi.fn(async () => undefined),
      onRemoveTag: vi.fn(async () => undefined),
    };
    const { rerender } = render(<RelationsHarness {...options} />);

    rerender(<RelationsHarness {...options} noteId="note-b" />);
    await waitFor(() => expect(screen.getByLabelText("Projetos").textContent).toBe("proj-b"));
    expect(screen.getByLabelText("Tags").textContent).toBe("tag-b");

    staleProjects.resolve(["proj-a"]);
    staleTags.resolve(["tag-a"]);
    await waitFor(() => expect(projectIdsMock).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Projetos").textContent).toBe("proj-b");
    expect(screen.getByLabelText("Tags").textContent).toBe("tag-b");
  });
});
