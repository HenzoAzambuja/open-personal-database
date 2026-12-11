import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NoteListItem } from "../src/components/layout/NoteListItem";
import { RecentNotes } from "../src/components/layout/RecentNotes";
import { Sidebar } from "../src/components/layout/Sidebar";
import type { Note } from "../src/types/models";

function createNote(id: string): Note {
  return {
    id,
    folder_id: null,
    title: `Note ${id}`,
    content: "",
    is_favorite: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("note lists", () => {
  it("keeps the all-notes collection available without a matching sidebar entry", () => {
    render(
      <Sidebar
        folders={[]}
        notes={[]}
        projects={[]}
        tags={[]}
        visibleNotes={[]}
        recentNotes={[]}
        recentNotesLoading={false}
        recentNotesError={null}
        selectedNoteId={null}
        collection={{ type: "all" }}
        onSelectCollection={vi.fn()}
        onSelectNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onCreateNote={vi.fn()}
        onCreateFolder={vi.fn()}
        onRenameFolder={vi.fn()}
        onDeleteFolder={vi.fn()}
        onCreateProject={vi.fn()}
        onEditProject={vi.fn()}
        onDeleteProject={vi.fn()}
        onCreateTag={vi.fn()}
        onRenameTag={vi.fn()}
        onDeleteTag={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Todas as notas/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Favoritas/ })).toBeTruthy();
  });

  it("renders only the four newest recent notes in their existing order", () => {
    const notes = ["6", "5", "4", "3", "2", "1"].map(createNote);

    render(
      <RecentNotes
        notes={notes}
        isLoading={false}
        error={null}
        selectedNoteId="4"
        onSelectNote={vi.fn()}
        onDeleteNote={vi.fn()}
      />,
    );

    const openButtons = screen.getAllByRole("button", { name: /^Abrir nota Note/ });
    expect(openButtons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Abrir nota Note 6",
      "Abrir nota Note 5",
      "Abrir nota Note 4",
      "Abrir nota Note 3",
    ]);
    expect(screen.queryByRole("button", { name: "Abrir nota Note 2" })).toBeNull();
    expect(openButtons[2].classList.contains("note-active")).toBe(true);
  });

  it("exposes delete access without opening the note when the action is clicked", () => {
    const note = createNote("1");
    const onSelect = vi.fn();
    const onDelete = vi.fn();

    render(
      <NoteListItem note={note} selected={false} onSelect={onSelect} onDelete={onDelete} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir nota Note 1" }));

    expect(onDelete).toHaveBeenCalledWith(note);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
