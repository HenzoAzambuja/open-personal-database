import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Editor } from "../src/components/editor/Editor";
import { DEFAULT_PREFERENCES } from "../src/lib/preferences";
import type { Note } from "../src/types/models";
import type { EditorPreferences } from "../src/types/preferences";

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

const note: Note = {
  id: "note-1",
  folder_id: null,
  title: "Editor preferences",
  content: "# Heading\n\nA paragraph.",
  is_favorite: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function renderEditor(preferences: EditorPreferences, backlinks: Note[] = []) {
  return render(
    <Editor
      note={note}
      notes={[note]}
      folders={[]}
      projects={[]}
      tags={[]}
      preferences={preferences}
      globalTheme="dark"
      isDirty={false}
      isSaving={false}
      backlinks={backlinks}
      backlinksLoading={false}
      backlinksError={null}
      onChange={vi.fn()}
      onSave={vi.fn()}
      onToggleFavorite={vi.fn()}
      onDeleteNote={vi.fn()}
      onSelectBacklink={vi.fn()}
      onNavigateNote={vi.fn()}
      onResolveNoteLink={vi.fn().mockResolvedValue(undefined)}
      onCreateNoteFromLink={vi.fn().mockResolvedValue(undefined)}
      onAddProject={vi.fn().mockResolvedValue(undefined)}
      onRemoveProject={vi.fn().mockResolvedValue(undefined)}
      onAddTag={vi.fn().mockResolvedValue(undefined)}
      onRemoveTag={vi.fn().mockResolvedValue(undefined)}
    />,
  );
}

describe("editor preferences", () => {
  it("applies theme, font, line wrap, default view, table of contents and statistics", async () => {
    const preferences: EditorPreferences = {
      ...DEFAULT_PREFERENCES.editor,
      fontSize: 18,
      lineHeight: 2,
      readingWidth: 900,
      theme: "light",
      defaultViewMode: "split",
      wordWrap: false,
      showStatistics: false,
    };
    const backlink: Note = { ...note, id: "backlink-1", title: "Referencing note" };
    const view = renderEditor(preferences, [backlink]);
    const editor = document.querySelector(".editor");
    expect(editor?.getAttribute("data-editor-theme")).toBe("light");
    expect((editor as HTMLElement).style.getPropertyValue("--editor-font-size")).toBe("18px");
    expect((editor as HTMLElement).style.getPropertyValue("--editor-line-height")).toBe("2");
    expect((editor as HTMLElement).style.getPropertyValue("--reading-width")).toBe("900px");
    expect(screen.getByLabelText("Conteúdo Markdown").getAttribute("wrap")).toBe("off");
    expect(screen.queryByRole("navigation", { name: "Sumário" })).toBeNull();
    expect(screen.queryByText("Nesta nota")).toBeNull();
    expect(screen.getByText("Backlinks")).toBeTruthy();
    expect(screen.getByText("Referencing note")).toBeTruthy();
    expect(document.querySelector(".editor-stats")).toBeNull();
    await waitFor(() => expect(document.querySelector(".editor-error")).toBeNull());

    view.rerender(
      <Editor
        note={note}
        notes={[note]}
        folders={[]}
        projects={[]}
        tags={[]}
        preferences={{ ...preferences, defaultViewMode: "preview" }}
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
        onResolveNoteLink={vi.fn().mockResolvedValue(undefined)}
        onCreateNoteFromLink={vi.fn().mockResolvedValue(undefined)}
        onAddProject={vi.fn().mockResolvedValue(undefined)}
        onRemoveProject={vi.fn().mockResolvedValue(undefined)}
        onAddTag={vi.fn().mockResolvedValue(undefined)}
        onRemoveTag={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.queryByLabelText("Conteúdo Markdown")).toBeNull();
  });
});
