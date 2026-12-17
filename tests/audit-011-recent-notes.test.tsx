import { StrictMode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import type { DashboardData, Note, NoteTemplate } from "../src/types/models";

const mocks = vi.hoisted(() => ({
  noteService: {
    list: vi.fn(),
    get: vi.fn(),
    backlinks: vi.fn(),
    linkResolutions: vi.fn(),
    resolveTitleLink: vi.fn(),
    recent: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    favorites: vi.fn(),
    search: vi.fn(),
    setFavorite: vi.fn(),
    inProject: vi.fn(),
    withTag: vi.fn(),
    projectIds: vi.fn(),
    tagIds: vi.fn(),
  },
  folderService: {
    list: vi.fn(),
    create: vi.fn(),
    rename: vi.fn(),
    delete: vi.fn(),
  },
  projectService: {
    list: vi.fn(),
    listSummaries: vi.fn(),
    getSummary: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    addNote: vi.fn(),
    removeNote: vi.fn(),
  },
  tagService: {
    list: vi.fn(),
    create: vi.fn(),
    rename: vi.fn(),
    delete: vi.fn(),
    addToNote: vi.fn(),
    removeFromNote: vi.fn(),
  },
  taskService: {
    create: vi.fn(),
    listAll: vi.fn(),
    listByProject: vi.fn(),
    get: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
    delete: vi.fn(),
    getDashboardData: vi.fn(),
  },
  templateService: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  searchService: { search: vi.fn() },
  attachmentService: {
    list: vi.fn(),
    add: vi.fn(),
    addDroppedPath: vi.fn(),
    get: vi.fn(),
    openExternally: vi.fn(),
    export: vi.fn(),
    delete: vi.fn(),
  },
  backupService: {
    create: vi.fn(),
    inspect: vi.fn(),
    restore: vi.fn(),
    listManaged: vi.fn(),
    deleteManaged: vi.fn(),
    deleteAllManaged: vi.fn(),
  },
  storageService: { getInfo: vi.fn() },
}));

vi.mock("../src/services/noteService", () => ({ noteService: mocks.noteService }));
vi.mock("../src/services/folderService", () => ({ folderService: mocks.folderService }));
vi.mock("../src/services/projectService", () => ({ projectService: mocks.projectService }));
vi.mock("../src/services/tagService", () => ({ tagService: mocks.tagService }));
vi.mock("../src/services/taskService", () => ({ taskService: mocks.taskService }));
vi.mock("../src/services/templateService", () => ({ templateService: mocks.templateService }));
vi.mock("../src/services/searchService", () => ({ searchService: mocks.searchService }));
vi.mock("../src/services/attachmentService", () => ({
  attachmentService: mocks.attachmentService,
}));
vi.mock("../src/services/backupService", () => ({ backupService: mocks.backupService }));
vi.mock("../src/services/storageService", () => ({ storageService: mocks.storageService }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(), openPath: vi.fn() }));

vi.stubGlobal("IntersectionObserver", class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
});

let createdNotes: Note[] = [];
let createdSequence = 0;

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id.toUpperCase()}`,
    content: "",
    is_favorite: false,
    created_at: "2026-01-01 10:00:00",
    updated_at: "2026-01-01 10:00:00",
    ...overrides,
  };
}

function createTemplate(overrides: Partial<NoteTemplate> = {}): NoteTemplate {
  return {
    id: "template-1",
    name: "Estudo",
    description: "Modelo de estudo",
    category: "Pessoal",
    icon: "FileText",
    content: "# Estudo\n\n## Resumo",
    is_builtin: false,
    created_at: "2026-01-01 10:00:00",
    updated_at: "2026-01-01 10:00:00",
    ...overrides,
  };
}

function emptyDashboard(): DashboardData {
  return {
    stats: {
      total_projects: 0,
      active_projects: 0,
      completed_projects: 0,
      todo_tasks: 0,
      in_progress_tasks: 0,
      done_tasks: 0,
      overdue_tasks: 0,
    },
    active_projects: [],
    todo_tasks: [],
    in_progress_tasks: [],
    overdue_tasks: [],
    recent_done_tasks: [],
    recent_activities: [],
  };
}

function configure({
  notes = [],
  recent = notes,
  templates = [],
}: {
  notes?: Note[];
  recent?: Note[];
  templates?: NoteTemplate[];
} = {}) {
  mocks.noteService.list.mockResolvedValue(notes);
  mocks.noteService.recent.mockResolvedValue(recent);
  mocks.noteService.get.mockImplementation(async (id: string) => {
    const note = notes.find((candidate) => candidate.id === id);
    if (!note) throw new Error(`nota ${id} não encontrada`);
    return note;
  });
  mocks.noteService.create.mockImplementation(
    async (title: string, content: string, folderId: string | null) => {
      createdSequence += 1;
      const note = createNote(`created-${createdSequence}`, {
        title,
        content,
        folder_id: folderId,
      });
      createdNotes.push(note);
      return note;
    },
  );
  mocks.noteService.update.mockImplementation(async (note: Note) => ({
    ...note,
    updated_at: "2026-01-02 10:00:00",
  }));
  mocks.noteService.delete.mockResolvedValue(undefined);
  mocks.noteService.backlinks.mockResolvedValue([]);
  mocks.noteService.linkResolutions.mockResolvedValue([]);
  mocks.noteService.resolveTitleLink.mockResolvedValue(undefined);
  mocks.noteService.favorites.mockResolvedValue([]);
  mocks.noteService.search.mockResolvedValue([]);
  mocks.noteService.setFavorite.mockResolvedValue(undefined);
  mocks.noteService.inProject.mockResolvedValue([]);
  mocks.noteService.withTag.mockResolvedValue([]);
  mocks.noteService.projectIds.mockResolvedValue([]);
  mocks.noteService.tagIds.mockResolvedValue([]);
  mocks.folderService.list.mockResolvedValue([]);
  mocks.projectService.list.mockResolvedValue([]);
  mocks.tagService.list.mockResolvedValue([]);
  mocks.taskService.getDashboardData.mockResolvedValue(emptyDashboard());
  mocks.templateService.list.mockResolvedValue(templates);
  mocks.searchService.search.mockResolvedValue({ items: [], total: 0, limit: 30, offset: 0 });
  mocks.attachmentService.list.mockResolvedValue([]);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function renderApp() {
  return render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

function recentSection(): HTMLElement {
  const section = screen.getByText("Recentes").closest("section");
  if (!(section instanceof HTMLElement)) throw new Error("Seção de recentes não encontrada");
  return section;
}

function titleInput(): HTMLInputElement {
  return screen.getByLabelText("Título da nota") as HTMLInputElement;
}

function navButton(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

function expectRecentNotLoading() {
  expect(within(recentSection()).queryByText("Carregando...")).toBeNull();
}

async function waitForRecent(title: string) {
  await waitFor(() => {
    expect(within(recentSection()).getByText(title)).toBeTruthy();
  });
}

async function openRecent(title: string) {
  fireEvent.click(within(recentSection()).getByRole("button", { name: `Abrir nota ${title}` }));
  await waitFor(() => expect(titleInput().value).toBe(title));
}

beforeEach(() => {
  vi.resetAllMocks();
  createdNotes = [];
  createdSequence = 0;
  configure();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AUDIT-011 recent notes behavior", () => {
  it("loads recent notes exactly once in StrictMode and keeps loading while pending", async () => {
    const note = createNote("a");
    configure({ notes: [note], recent: [] });
    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);

    renderApp();

    await waitFor(() => expect(mocks.noteService.recent).toHaveBeenCalledTimes(1));
    expect(within(recentSection()).getByText("Carregando...")).toBeTruthy();

    pending.resolve([note]);
    await waitForRecent("Nota A");
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(1);
    expectRecentNotLoading();
  });

  it("creates a note with one silent refresh and preserves selection, collection, and history", async () => {
    const note = createNote("a");
    configure({ notes: [note], recent: [note] });
    renderApp();
    await waitForRecent("Nota A");
    await openRecent("Nota A");
    expect(mocks.noteService.get).toHaveBeenCalledTimes(1);
    const callsBefore = mocks.noteService.recent.mock.calls.length;
    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);

    fireEvent.click(screen.getByTitle("Criar nota"));

    await waitFor(() => expect(mocks.noteService.create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(titleInput().value).toBe("Nova nota"));
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore + 1);
    expectRecentNotLoading();
    expect(within(recentSection()).getByText("Nota A")).toBeTruthy();
    expect(mocks.noteService.get).toHaveBeenCalledTimes(1);
    expect(navButton("Todas as notas").className).toContain("nav-active");
    expect((screen.getByTitle("Voltar à nota anterior") as HTMLButtonElement).disabled).toBe(false);

    pending.resolve([createdNotes[0], note]);
    await waitFor(() => expect(within(recentSection()).getByText("Nova nota")).toBeTruthy());

    fireEvent.click(screen.getByTitle("Voltar à nota anterior"));
    await waitFor(() => expect(titleInput().value).toBe("Nota A"));
    expect(mocks.noteService.get).toHaveBeenCalledTimes(2);
  });

  it("creates a note from a template with one silent refresh", async () => {
    const note = createNote("a");
    const template = createTemplate();
    configure({ notes: [note], recent: [note], templates: [template] });
    renderApp();
    await waitForRecent("Nota A");
    const callsBefore = mocks.noteService.recent.mock.calls.length;
    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);

    fireEvent.click(screen.getByRole("button", { name: /Usar template/ }));
    const dialog = await screen.findByRole("dialog", { name: "Usar template" });
    fireEvent.click(await within(dialog).findByRole("button", { name: /Estudo/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar nota" }));

    await waitFor(() =>
      expect(mocks.noteService.create).toHaveBeenCalledWith("Estudo", template.content, null),
    );
    await waitFor(() => expect(titleInput().value).toBe("Estudo"));
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore + 1);
    expectRecentNotLoading();
    expect(mocks.noteService.get).not.toHaveBeenCalled();
    expect(navButton("Todas as notas").className).toContain("nav-active");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    pending.resolve([createdNotes[0], note]);
    await waitFor(() => expect(within(recentSection()).getByText("Estudo")).toBeTruthy());
  });

  it("creates a note from a reference with one silent refresh", async () => {
    const source = createNote("source", { title: "Fonte", content: "[[Nova nota]]" });
    configure({ notes: [source], recent: [source] });
    renderApp();
    await waitForRecent("Fonte");
    await openRecent("Fonte");

    fireEvent.click(screen.getByTitle("Edição e visualização"));
    fireEvent.click(await screen.findByRole("link", { name: "Nova nota" }));
    const dialog = await screen.findByRole("dialog", { name: "Resolver referência" });
    const callsBefore = mocks.noteService.recent.mock.calls.length;
    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);

    fireEvent.click(within(dialog).getByRole("button", { name: /Criar nota/ }));

    await waitFor(() =>
      expect(mocks.noteService.create).toHaveBeenCalledWith("Nova nota", "", null),
    );
    await waitFor(() => expect(titleInput().value).toBe("Nova nota"));
    const created = createdNotes[0];
    expect(mocks.noteService.resolveTitleLink).toHaveBeenCalledWith(
      "source",
      "Nova nota",
      created.id,
    );
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore + 1);
    expectRecentNotLoading();
    expect(mocks.noteService.get).toHaveBeenCalledTimes(1);
    expect(navButton("Todas as notas").className).toContain("nav-active");
    expect((screen.getByTitle("Voltar à nota anterior") as HTMLButtonElement).disabled).toBe(false);

    pending.resolve([created, source]);
    await waitFor(() => expect(within(recentSection()).getByText("Nova nota")).toBeTruthy());
  });

  it("deletes the selected note and always goes Home without opening another history note", async () => {
    const noteA = createNote("a");
    const noteB = createNote("b");
    configure({ notes: [noteA, noteB], recent: [noteA, noteB] });
    renderApp();
    await waitForRecent("Nota A");
    await openRecent("Nota A");
    await openRecent("Nota B");
    expect(mocks.noteService.get).toHaveBeenCalledTimes(2);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const callsBefore = mocks.noteService.recent.mock.calls.length;
    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);

    fireEvent.click(screen.getByTitle("Excluir nota"));

    await waitFor(() => expect(mocks.noteService.delete).toHaveBeenCalledWith("b"));
    await waitFor(() => expect(screen.getByText("Continuar trabalhando")).toBeTruthy());
    expect(confirm).toHaveBeenCalled();
    expect(screen.queryByLabelText("Título da nota")).toBeNull();
    expect(mocks.noteService.get).toHaveBeenCalledTimes(2);
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore + 1);
    expectRecentNotLoading();
    expect(within(recentSection()).getByText("Nota A")).toBeTruthy();
    expect(within(recentSection()).getByText("Nota B")).toBeTruthy();
    expect(navButton("Início").className).toContain("nav-active");
    expect((screen.getByTitle("Voltar à nota anterior") as HTMLButtonElement).disabled).toBe(true);

    pending.resolve([noteA]);
    await waitFor(() => expect(within(recentSection()).queryByText("Nota B")).toBeNull());
  });

  it("deletes a non-selected note while preserving the open note, collection, and history", async () => {
    const noteA = createNote("a");
    const noteB = createNote("b");
    configure({ notes: [noteA, noteB], recent: [noteA, noteB] });
    renderApp();
    await waitForRecent("Nota A");
    await openRecent("Nota A");
    await openRecent("Nota B");
    expect(mocks.noteService.get).toHaveBeenCalledTimes(2);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const callsBefore = mocks.noteService.recent.mock.calls.length;
    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);

    fireEvent.click(
      within(recentSection()).getByRole("button", { name: "Excluir nota Nota A" }),
    );

    await waitFor(() => expect(mocks.noteService.delete).toHaveBeenCalledWith("a"));
    expect(titleInput().value).toBe("Nota B");
    expect(navButton("Todas as notas").className).toContain("nav-active");
    expect(mocks.noteService.get).toHaveBeenCalledTimes(2);
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore + 1);
    expectRecentNotLoading();
    expect(within(recentSection()).getByText("Nota A")).toBeTruthy();
    expect((screen.getByTitle("Voltar à nota anterior") as HTMLButtonElement).disabled).toBe(true);

    pending.resolve([noteB]);
    await waitFor(() => expect(within(recentSection()).queryByText("Nota A")).toBeNull());
  });

  it("refreshes once when opening a different note and not at all when repeating the current note", async () => {
    const noteA = createNote("a");
    const noteB = createNote("b");
    configure({ notes: [noteA, noteB], recent: [noteA, noteB] });
    renderApp();
    await waitForRecent("Nota A");
    const initialCalls = mocks.noteService.recent.mock.calls.length;
    await openRecent("Nota A");
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(initialCalls + 1);
    expectRecentNotLoading();

    fireEvent.click(within(recentSection()).getByRole("button", { name: "Abrir nota Nota A" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.noteService.get).toHaveBeenCalledTimes(1);
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(initialCalls + 1);

    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);
    fireEvent.click(within(recentSection()).getByRole("button", { name: "Abrir nota Nota B" }));
    await waitFor(() => expect(titleInput().value).toBe("Nota B"));
    expect(mocks.noteService.get).toHaveBeenCalledTimes(2);
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(initialCalls + 2);
    expectRecentNotLoading();

    pending.resolve([noteB, noteA]);
    await waitFor(() => expect(within(recentSection()).getByText("Nota B")).toBeTruthy());
  });

  it("does not refresh recent notes for content-only autosave and refreshes once for a title change", async () => {
    const note = createNote("a");
    configure({ notes: [note], recent: [note] });
    renderApp();
    await waitForRecent("Nota A");
    await openRecent("Nota A");
    const callsBefore = mocks.noteService.recent.mock.calls.length;

    fireEvent.change(screen.getByLabelText("Conteúdo Markdown"), {
      target: { value: "novo conteúdo" },
    });
    await waitFor(() => expect(mocks.noteService.update).toHaveBeenCalledTimes(1), {
      timeout: 1500,
    });
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore);
    expectRecentNotLoading();

    const pending = deferred<Note[]>();
    mocks.noteService.recent.mockReturnValueOnce(pending.promise);
    fireEvent.change(screen.getByLabelText("Título da nota"), {
      target: { value: "Nota A atualizada" },
    });
    await waitFor(() => expect(mocks.noteService.update).toHaveBeenCalledTimes(2), {
      timeout: 1500,
    });
    expect(mocks.noteService.recent).toHaveBeenCalledTimes(callsBefore + 1);
    expectRecentNotLoading();

    pending.resolve([{ ...note, title: "Nota A atualizada" }]);
    await waitFor(() =>
      expect(within(recentSection()).getByText("Nota A atualizada")).toBeTruthy(),
    );
  });
});
