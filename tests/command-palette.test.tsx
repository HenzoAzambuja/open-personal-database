import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "../src/components/command-palette/CommandPalette";
import type { CommandPaletteProps } from "../src/components/command-palette/CommandPalette";
import { filterCommands } from "../src/components/command-palette/commandRegistry";
import type { Folder, Note, NoteTemplate, Project, SearchResult, Tag } from "../src/types/models";

const { searchMock } = vi.hoisted(() => ({ searchMock: vi.fn() }));
vi.mock("../src/services/searchService", () => ({
  searchService: { search: searchMock },
}));

const note: Note = {
  id: "note-1",
  folder_id: null,
  title: "Nota recente",
  content: "",
  is_favorite: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

const project: Project = {
  id: "project-1",
  name: "Projeto Alfa",
  description: null,
  status: "active",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

const folder: Folder = {
  id: "folder-1",
  name: "Estudos",
  parent_id: null,
  created_at: "2026-01-01T00:00:00Z",
};

const tag: Tag = { id: "tag-1", name: "pesquisa", color: null };
const template: NoteTemplate = {
  id: "custom-meeting", name: "Reunião", description: "Registro de reuniões", category: "Trabalho",
  icon: "Users", content: "# Reunião", is_builtin: false,
  created_at: "2026-01-01", updated_at: "2026-01-01",
};

function searchResult(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    entityType: "note",
    entityId: "search-note",
    title: "Resultado da busca",
    snippet: "Trecho encontrado",
    folderId: null,
    folderName: null,
    updatedAt: null,
    isFavorite: false,
    description: null,
    status: null,
    projectId: null,
    projectName: null,
    priority: null,
    dueDate: null,
    isOverdue: null,
    color: null,
    rank: 0,
    ...overrides,
  };
}

function createProps(overrides: Partial<CommandPaletteProps> = {}): CommandPaletteProps {
  return {
    isOpen: true,
    query: "",
    shortcutLabel: "Ctrl+K",
    theme: "dark",
    canCreateTask: false,
    usage: {},
    recentNotes: [note],
    projects: [project],
    folders: [folder],
    tags: [tag],
    onQueryChange: vi.fn(),
    onClose: vi.fn(),
    onRecordUsage: vi.fn(),
    onCreateNote: vi.fn(),
    onCreateProject: vi.fn(),
    onCreateTask: vi.fn(),
    onNavigate: vi.fn(),
    onOpenSettings: vi.fn(),
    onToggleTheme: vi.fn(),
    onSearchNotes: vi.fn(),
    onOpenNote: vi.fn(),
    onOpenSearchResult: vi.fn(),
    ...overrides,
  };
}

interface HarnessProps extends Partial<CommandPaletteProps> {
  triggerLabel?: string;
}

/**
 * Controlled harness mirrors how App owns the palette query/open state.
 */
function Harness({ triggerLabel, ...overrides }: HarnessProps) {
  const [isOpen, setIsOpen] = useState(overrides.isOpen ?? true);
  const [query, setQuery] = useState(overrides.query ?? "");
  const base = createProps(overrides);

  return (
    <>
      {triggerLabel && (
        <button type="button" onClick={() => setIsOpen(true)}>
          {triggerLabel}
        </button>
      )}
      <CommandPalette
        {...base}
        isOpen={isOpen}
        query={query}
        onQueryChange={setQuery}
        onClose={() => {
          base.onClose();
          setIsOpen(false);
        }}
      />
    </>
  );
}

beforeEach(() => {
  searchMock.mockResolvedValue({ items: [], total: 0, limit: 30, offset: 0 });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("command palette", () => {
  it("does not render while closed", () => {
    render(<CommandPalette {...createProps({ isOpen: false })} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("finds templates by name and opens the selected template", () => {
    const onUseTemplate = vi.fn();
    render(<CommandPalette {...createProps({ query: "Reunião", templates: [template], onUseTemplate })} />);
    fireEvent.click(screen.getByRole("option", { name: /Reunião/ }));
    expect(onUseTemplate).toHaveBeenCalledWith(template);
  });

  it("opens focused and groups quick actions, navigation, and recent entities", () => {
    render(<CommandPalette {...createProps()} />);

    const input = screen.getByRole("combobox", { name: "Buscar ou executar um comando" });
    expect(document.activeElement).toBe(input);
    expect(screen.getByPlaceholderText("Buscar ou executar um comando...")).toBe(input);

    const headings = Array.from(
      document.querySelectorAll(".command-palette-group-heading span"),
      (element) => element.textContent,
    );
    expect(headings).toEqual([
      "Ações",
      "Navegação",
      "Notas",
      "Projetos",
      "Pastas",
      "Tags",
    ]);

    expect(screen.getByRole("option", { name: /Nova nota/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Abrir configurações/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Nota recente/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Projeto Alfa/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Estudos/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /pesquisa/ })).toBeTruthy();
    expect(screen.getByText("↑")).toBeTruthy();
    expect(screen.getByText("Enter")).toBeTruthy();
    expect(screen.getByText("Esc")).toBeTruthy();
    expect(screen.getByText("Ctrl+K")).toBeTruthy();
  });

  it("moves the active option with arrows and executes with Enter", () => {
    const props = createProps();
    render(<CommandPalette {...props} />);

    const input = screen.getByRole("combobox");
    const options = screen.getAllByRole("option");
    expect(options[0].getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(options[0].getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onRecordUsage).toHaveBeenCalledWith("action:new-note");
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onCreateNote).toHaveBeenCalledOnce();
  });

  it("closes with Escape and keeps focus inside the dialog with Tab", () => {
    const props = createProps();
    render(<CommandPalette {...props} />);

    const input = screen.getByRole("combobox", { name: "Buscar ou executar um comando" });
    const close = screen.getByRole("button", { name: "Fechar paleta de comandos" });

    close.focus();
    fireEvent.keyDown(close, { key: "Tab" });
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("restores focus to the element that opened the palette", () => {
    render(<Harness triggerLabel="Abrir paleta" isOpen={false} />);

    const trigger = screen.getByRole("button", { name: "Abrir paleta" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("searches incrementally, renders highlighted text as text, and opens a result", async () => {
    searchMock.mockResolvedValue({
      items: [
        searchResult({
          title: "Nota <mark>Alfa</mark>",
          snippet: "Conteúdo <mark>Alfa</mark>",
        }),
      ],
      total: 1,
      limit: 30,
      offset: 0,
    });
    const props = createProps();
    const { container } = render(<Harness onClose={props.onClose} onOpenSearchResult={props.onOpenSearchResult} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "alfa" } });

    await waitFor(() => expect(searchMock).toHaveBeenCalledWith("alfa", expect.any(Object), 0));
    await waitFor(() =>
      expect(container.querySelector(".command-palette-item-title")?.textContent).toContain(
        "Nota Alfa",
      ),
    );
    expect(container.querySelector("mark")).toBeTruthy();
    expect(container.querySelector("script")).toBeNull();

    fireEvent.click(container.querySelector('[role="option"]') as HTMLElement);
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onOpenSearchResult).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: "search-note" }),
    );
  });

  it("shows a loading state while content search is pending", async () => {
    searchMock.mockReturnValueOnce(new Promise(() => undefined));
    render(<Harness />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "alfa" } });
    expect(await screen.findByText("Buscando...")).toBeTruthy();
    await waitFor(() => expect(searchMock).toHaveBeenCalledTimes(1));
  });

  it("shows an empty state when content search has no results", async () => {
    render(<Harness />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "semresultado" } });
    expect(await screen.findByText("Nenhum resultado encontrado")).toBeTruthy();
  });

  it("shows search failures and retries the query", async () => {
    searchMock.mockRejectedValueOnce(new Error("offline"));
    render(<Harness />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "falha" } });
    expect((await screen.findByRole("alert")).textContent).toContain("Falha na busca");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(searchMock).toHaveBeenCalledTimes(2));
  });

  it("clears the query and skips searches shorter than two characters", () => {
    render(<Harness query="a" />);

    expect(screen.getByText(/pelo menos 2 caracteres/)).toBeTruthy();
    expect(searchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Limpar pesquisa" }));
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });

  it("only exposes task creation when a project flow is available", () => {
    const props = createProps({ canCreateTask: false });
    const { rerender } = render(<CommandPalette {...props} />);
    expect(screen.queryByRole("option", { name: /Nova tarefa/ })).toBeNull();

    rerender(<CommandPalette {...props} canCreateTask />);
    fireEvent.click(screen.getByRole("option", { name: /Nova tarefa/ }));
    expect(props.onCreateTask).toHaveBeenCalledOnce();
  });

  it("orders quick actions by session usage and filters accented text", () => {
    const props = createProps({ usage: { "action:new-project": 2 } });
    render(<CommandPalette {...props} />);

    const options = screen.getAllByRole("option");
    expect(options[0].textContent).toContain("Novo projeto");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "configuracoes" } });
    expect(screen.getByRole("option", { name: /Abrir configurações/ })).toBeTruthy();
  });
});

describe("command registry", () => {
  it("filters commands by all query tokens ignoring accents and case", () => {
    const commands = [
      {
        id: "action:settings",
        category: "action" as const,
        title: "Abrir configurações",
        description: "Preferências e atalhos",
        icon: () => null,
        keywords: ["ajustes"],
        execute: vi.fn(),
      },
      {
        id: "action:theme",
        category: "action" as const,
        title: "Alternar tema",
        description: "Aparência",
        icon: () => null,
        execute: vi.fn(),
      },
    ];

    expect(filterCommands(commands, "CONFIGURACOES")).toEqual([commands[0]]);
    expect(filterCommands(commands, "tema aparencia")).toEqual([commands[1]]);
  });
});
