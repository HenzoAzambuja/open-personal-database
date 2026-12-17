import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEditorDraft } from "../src/hooks/useEditorDraft";
import type { Note } from "../src/types/models";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type NoteDraftPatch = Partial<Pick<Note, "title" | "content" | "folder_id">>;

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id}`,
    content: `Conteúdo ${id}`,
    is_favorite: false,
    created_at: "2025-01-01 10:00:00",
    updated_at: "2025-01-01 10:00:00",
    ...overrides,
  };
}

function DraftHarness({
  note,
  onChange,
}: {
  note: Note | null;
  onChange: (patch: NoteDraftPatch) => void;
}) {
  const { note: draft, updateDraft } = useEditorDraft(note, onChange);
  return (
    <>
      <output aria-label="Título">{draft?.title ?? ""}</output>
      <output aria-label="Conteúdo">{draft?.content ?? ""}</output>
      <button onClick={() => updateDraft({ title: "Editado" })}>Editar título</button>
      <button onClick={() => updateDraft({ content: "Novo conteúdo" })}>Editar conteúdo</button>
    </>
  );
}

describe("useEditorDraft", () => {
  it("applies patches locally and forwards them to onChange", async () => {
    const onChange = vi.fn<(patch: NoteDraftPatch) => void>();
    render(<DraftHarness note={createNote("a")} onChange={onChange} />);

    expect(screen.getByLabelText("Título").textContent).toBe("Nota a");

    fireEvent.click(screen.getByRole("button", { name: "Editar título" }));
    await waitFor(() => expect(screen.getByLabelText("Título").textContent).toBe("Editado"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ title: "Editado" });

    fireEvent.click(screen.getByRole("button", { name: "Editar conteúdo" }));
    await waitFor(() => expect(screen.getByLabelText("Conteúdo").textContent).toBe("Novo conteúdo"));
    expect(onChange).toHaveBeenCalledWith({ content: "Novo conteúdo" });
  });

  it("syncs to the received note when the note changes", async () => {
    const onChange = vi.fn<(patch: NoteDraftPatch) => void>();
    const { rerender } = render(<DraftHarness note={createNote("a")} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar título" }));
    await waitFor(() => expect(screen.getByLabelText("Título").textContent).toBe("Editado"));

    rerender(<DraftHarness note={createNote("b")} onChange={onChange} />);
    await waitFor(() => expect(screen.getByLabelText("Título").textContent).toBe("Nota b"));
    expect(screen.getByLabelText("Conteúdo").textContent).toBe("Conteúdo b");

    fireEvent.click(screen.getByRole("button", { name: "Editar conteúdo" }));
    await waitFor(() => expect(screen.getByLabelText("Conteúdo").textContent).toBe("Novo conteúdo"));
    expect(onChange).toHaveBeenLastCalledWith({ content: "Novo conteúdo" });
  });

  it("does nothing when there is no note", () => {
    const onChange = vi.fn<(patch: NoteDraftPatch) => void>();
    render(<DraftHarness note={null} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar título" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar conteúdo" }));

    expect(screen.getByLabelText("Título").textContent).toBe("");
    expect(onChange).not.toHaveBeenCalled();
  });
});
