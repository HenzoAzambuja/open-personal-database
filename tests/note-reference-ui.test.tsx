import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "../src/components/editor/Editor";
import { DEFAULT_PREFERENCES } from "../src/lib/preferences";
import type { Note } from "../src/types/models";

vi.mock("../src/services/attachmentService", () => ({
  attachmentService: {
    list: vi.fn().mockResolvedValue([]),
    add: vi.fn(),
    addDroppedPath: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    managedPath: vi.fn(),
    export: vi.fn(),
  },
}));

vi.mock("../src/services/noteService", () => ({
  noteService: {
    linkResolutions: vi.fn().mockResolvedValue([]),
    projectIds: vi.fn().mockResolvedValue([]),
    tagIds: vi.fn().mockResolvedValue([]),
  },
}));

vi.stubGlobal("IntersectionObserver", class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
});

afterEach(cleanup);

const sourceNote: Note = {
  id: "source-id",
  folder_id: null,
  title: "Source",
  content: "Estudando [[Python Avançado]].",
  is_favorite: false,
  created_at: "2026-01-01 00:00:00",
  updated_at: "2026-01-01 00:00:00",
};

function renderEditor(
  notes: Note[],
  onResolveNoteLink = vi.fn().mockResolvedValue(undefined),
  onCreateNoteFromLink = vi.fn().mockResolvedValue(undefined),
) {
  return {
    onResolveNoteLink,
    onCreateNoteFromLink,
    ...render(
      <Editor
        note={sourceNote}
        notes={notes}
        folders={[]}
        projects={[]}
        tags={[]}
        preferences={{ ...DEFAULT_PREFERENCES.editor, defaultViewMode: "preview" }}
        globalTheme="dark"
        isDirty={false}
        isSaving={false}
        backlinks={[]}
        backlinksLoading={false}
        backlinksError={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteNote={vi.fn()}
        onSelectBacklink={vi.fn()}
        onNavigateNote={vi.fn()}
        onResolveNoteLink={onResolveNoteLink}
        onCreateNoteFromLink={onCreateNoteFromLink}
        onAddProject={vi.fn().mockResolvedValue(undefined)}
        onRemoveProject={vi.fn().mockResolvedValue(undefined)}
        onAddTag={vi.fn().mockResolvedValue(undefined)}
        onRemoveTag={vi.fn().mockResolvedValue(undefined)}
      />,
    ),
  };
}

describe("links por título no editor", () => {
  it("apresenta a criação rápida para uma referência inexistente", async () => {
    const { onCreateNoteFromLink } = renderEditor([sourceNote]);

    fireEvent.click(await screen.findByRole("link", { name: "Python Avançado" }));

    const createButton = await screen.findByRole("button", {
      name: "Criar nota “Python Avançado”",
    });
    fireEvent.click(createButton);

    await waitFor(() => {
      expect(onCreateNoteFromLink).toHaveBeenCalledWith(sourceNote.id, "Python Avançado");
    });
  });

  it("exibe contexto para distinguir notas com o mesmo título", async () => {
    const duplicateOne: Note = {
      ...sourceNote,
      id: "duplicate-one",
      title: "Python Avançado",
      folder_id: "folder-one",
      content: "Curso de backend.",
    };
    const duplicateTwo: Note = {
      ...sourceNote,
      id: "duplicate-two",
      title: "Python Avançado",
      folder_id: "folder-two",
      content: "Anotações de machine learning.",
    };
    const onResolveNoteLink = vi.fn().mockResolvedValue(undefined);
    const view = renderEditor(
      [sourceNote, duplicateOne, duplicateTwo],
      onResolveNoteLink,
    );

    fireEvent.click(await screen.findByRole("link", { name: "Python Avançado" }));
    const candidates = view.container.querySelectorAll(".note-link-candidate");
    expect(candidates).toHaveLength(2);
    expect(screen.getByText((text) => text.includes("Curso de backend."))).toBeTruthy();
    expect(screen.getByText((text) => text.includes("Anotações de machine learning."))).toBeTruthy();

    fireEvent.click(candidates[1]);

    await waitFor(() => {
      expect(onResolveNoteLink).toHaveBeenCalledWith(
        sourceNote.id,
        "Python Avançado",
        duplicateTwo.id,
      );
    });
  });
});
