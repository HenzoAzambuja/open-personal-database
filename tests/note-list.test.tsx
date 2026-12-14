import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoteListItem } from "../src/components/layout/NoteListItem";
import { RecentNotes } from "../src/components/layout/RecentNotes";
import { Sidebar } from "../src/components/layout/Sidebar";
import type { Folder, Note, Project, Tag } from "../src/types/models";

afterEach(cleanup);

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Note ${id}`,
    content: "",
    is_favorite: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

type SidebarProps = ComponentProps<typeof Sidebar>;

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  const props: SidebarProps = {
    folders: [],
    notes: [],
    projects: [],
    tags: [],
    visibleNotes: [],
    recentNotes: [],
    recentNotesLoading: false,
    recentNotesError: null,
    selectedNoteId: null,
    collection: { type: "all" },
    onSelectCollection: vi.fn(),
    onSelectNote: vi.fn(),
    onDeleteNote: vi.fn(),
    onCreateNote: vi.fn(),
    onCreateFolder: vi.fn(),
    onRenameFolder: vi.fn(),
    onDeleteFolder: vi.fn(),
    onCreateProject: vi.fn(),
    onEditProject: vi.fn(),
    onDeleteProject: vi.fn(),
    onCreateTag: vi.fn(),
    onRenameTag: vi.fn(),
    onDeleteTag: vi.fn(),
    ...overrides,
  };

  return { ...render(<Sidebar {...props} />), props };
}

describe("note lists", () => {
  it("renders and selects the all-notes collection", () => {
    const { props } = renderSidebar({ collection: { type: "all" } });
    const allNotesButton = screen.getByRole("button", { name: /Todas as notas/ });

    expect(allNotesButton.classList.contains("nav-active")).toBe(true);
    expect(screen.getByRole("button", { name: /Favoritas/ })).toBeTruthy();

    fireEvent.click(allNotesButton);

    expect(props.onSelectCollection).toHaveBeenCalledWith({ type: "all" });
  });

  it("renders and selects the home collection without the note list", () => {
    const { props } = renderSidebar({ collection: { type: "home" } });
    const homeButton = screen.getByRole("button", { name: /Início/ });

    expect(homeButton.classList.contains("nav-active")).toBe(true);
    expect(document.querySelector(".collection-note-list")).toBeNull();

    fireEvent.click(homeButton);

    expect(props.onSelectCollection).toHaveBeenCalledWith({ type: "home" });
  });

  it("shows every note supplied by the all-notes collection, including notes without a folder", () => {
    const notes = [
      createNote("loose", { title: "Nota independente" }),
      createNote("folder-note", { title: "Nota em pasta", folder_id: "folder-1" }),
      createNote("project-note", { title: "Nota de projeto" }),
      createNote("tag-note", { title: "Nota com tag" }),
    ];

    renderSidebar({ notes, visibleNotes: notes, collection: { type: "all" } });

    const collectionList = document.querySelector(".collection-note-list");
    expect(collectionList).not.toBeNull();
    const collectionQueries = within(collectionList as HTMLElement);
    for (const note of notes) {
      expect(collectionQueries.getByRole("button", { name: `Abrir nota ${note.title}` })).toBeTruthy();
    }
  });

  it("keeps standalone notes out of Pastas and retains the empty-folders message", () => {
    const standaloneNote = createNote("loose", { title: "Nota independente" });
    const { container } = renderSidebar({ notes: [standaloneNote], folders: [], collection: { type: "dashboard" } });
    const folderSection = container.querySelector(".tree-list")?.closest(".sidebar-section");

    expect(folderSection).not.toBeNull();
    expect(within(folderSection as HTMLElement).getByText("Nenhuma pasta criada.")).toBeTruthy();
    expect(within(folderSection as HTMLElement).queryByRole("button", { name: "Abrir nota Nota independente" })).toBeNull();
  });

  it("shows only folder entries in the Pastas tree while keeping nested folder notes", () => {
    const folders: Folder[] = [{ id: "folder-1", name: "Estudos", parent_id: null, created_at: "2026-01-01T00:00:00Z" }];
    const looseNote = createNote("loose", { title: "Nota independente" });
    const folderNote = createNote("folder-note", { title: "Nota em Estudos", folder_id: "folder-1" });
    const { container } = renderSidebar({
      folders,
      notes: [looseNote, folderNote],
      visibleNotes: [looseNote, folderNote],
      collection: { type: "all" },
    });
    const folderSection = container.querySelector(".tree-list")?.closest(".sidebar-section");
    const folderQueries = within(folderSection as HTMLElement);

    expect(folderQueries.getByText("Estudos")).toBeTruthy();
    expect(folderQueries.getByRole("button", { name: "Abrir nota Nota em Estudos" })).toBeTruthy();
    expect(folderQueries.queryByRole("button", { name: "Abrir nota Nota independente" })).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir nota Nota independente" })).toBeTruthy();
  });

  it("preserves navigation to favorites, projects, and tags", () => {
    const project: Project = {
      id: "project-1", name: "Projeto Alfa", description: null, status: "active",
      created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    };
    const tag: Tag = { id: "tag-1", name: "Pesquisa", color: null };
    const { props } = renderSidebar({ projects: [project], tags: [tag] });

    fireEvent.click(screen.getByRole("button", { name: /Favoritas/ }));
    expect(props.onSelectCollection).toHaveBeenLastCalledWith({ type: "favorites" });

    fireEvent.click(screen.getByRole("button", { name: "Projeto Alfa" }));
    expect(props.onSelectCollection).toHaveBeenLastCalledWith({ type: "project", id: project.id });

    fireEvent.click(screen.getByRole("button", { name: "Pesquisa" }));
    expect(props.onSelectCollection).toHaveBeenLastCalledWith({ type: "tag", id: tag.id });
    expect(screen.getByTitle("Criar projeto")).toBeTruthy();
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
