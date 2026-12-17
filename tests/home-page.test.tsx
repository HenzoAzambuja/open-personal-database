import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../src/components/home/HomePage";
import type { HomePageProps } from "../src/components/home/HomePage";
import type { DashboardData, Note, Project, Task } from "../src/types/models";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id}`,
    content: "",
    is_favorite: false,
    created_at: "2026-01-10 08:00:00",
    updated_at: "2026-01-10 08:00:00",
    ...overrides,
  };
}

function createProject(id: string, overrides: Partial<Project> = {}): Project {
  return {
    id,
    name: `Projeto ${id}`,
    description: null,
    status: "active",
    created_at: "2026-01-01 08:00:00",
    updated_at: "2026-01-10 08:00:00",
    ...overrides,
  };
}

function createTask(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    project_id: "project-1",
    project_name: "Projeto Alfa",
    title: `Tarefa ${id}`,
    description: null,
    status: "todo",
    priority: "medium",
    due_date: null,
    is_overdue: false,
    created_at: "2026-01-01 08:00:00",
    updated_at: "2026-01-01 08:00:00",
    completed_at: null,
    ...overrides,
  };
}

function createDashboard(overrides: Partial<DashboardData> = {}): DashboardData {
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
    ...overrides,
  };
}

function renderHome(overrides: Partial<HomePageProps> = {}) {
  const props: HomePageProps = {
    recentNotes: [],
    recentLoading: false,
    recentError: null,
    notes: [],
    notesLoading: false,
    notesError: null,
    projects: [],
    projectsLoading: false,
    projectsError: null,
    dashboardData: createDashboard(),
    dashboardLoading: false,
    dashboardError: null,
    searchShortcutLabel: "Ctrl+K",
    onFocusSearch: vi.fn(),
    onCreateNote: vi.fn(),
    onSelectNote: vi.fn(),
    onOpenAllNotes: vi.fn(),
    onOpenFavorites: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenProject: vi.fn(),
    onCreateProject: vi.fn(),
    ...overrides,
  };

  return { ...render(<HomePage {...props} />), props };
}

describe("HomePage", () => {
  it("renders the greeting, search shortcut and quick actions", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 10, 9, 30));
    const { props } = renderHome();

    expect(screen.getByRole("heading", { name: "Bom dia" })).toBeTruthy();
    expect(screen.queryByText("Seu espaço de conhecimento")).toBeNull();
    expect(screen.getByText("Ctrl+K")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Buscar notas, tarefas e projetos" }));
    expect(props.onFocusSearch).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: /Nova nota/ }));
    expect(props.onCreateNote).toHaveBeenCalledOnce();

    const templateButton = screen.getByRole("button", { name: /Usar template/ });
    expect(templateButton).toHaveProperty("disabled", true);
    expect(screen.getByText("Em breve")).toBeTruthy();
  });

  it("opens the template selector from the Home action", () => {
    const onUseTemplate = vi.fn();
    renderHome({ onUseTemplate });
    fireEvent.click(screen.getByRole("button", { name: /Usar template/ }));
    expect(onUseTemplate).toHaveBeenCalledOnce();
  });

  it("shows at most five recent notes and opens the selected one", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-10T12:00:00Z"));
    const recentNotes = Array.from({ length: 6 }, (_, index) =>
      createNote(`n${index + 1}`, {
        title: `Recente ${index + 1}`,
        updated_at: "2026-01-10 11:55:00",
      }),
    );
    const { props } = renderHome({ recentNotes });

    expect(screen.getByText("Recente 1")).toBeTruthy();
    expect(screen.getByText("Recente 5")).toBeTruthy();
    expect(screen.queryByText("Recente 6")).toBeNull();
    expect(screen.getAllByText("há 5 min")).toHaveLength(5);

    fireEvent.click(screen.getByRole("button", { name: "Abrir nota Recente 1" }));
    expect(props.onSelectNote).toHaveBeenCalledWith("n1");
  });

  it("opens a favorite note without showing the favorite count in the subtitle", () => {
    const notes = [
      createNote("f1", {
        title: "Favorita A",
        is_favorite: true,
        updated_at: "2026-01-10 10:00:00",
      }),
      createNote("f2", {
        title: "Favorita B",
        is_favorite: true,
        updated_at: "2026-01-10 09:00:00",
      }),
      createNote("n1", { title: "Nota comum" }),
    ];
    const { props } = renderHome({ notes });

    expect(screen.queryByText("2 notas favoritas")).toBeNull();
    expect(screen.queryByText("Nota comum")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Abrir nota Favorita A" }));
    expect(props.onSelectNote).toHaveBeenCalledWith("f1");
  });

  it("summarizes open tasks and opens the dashboard", () => {
    const urgent = createTask("t1", {
      title: "Tarefa urgente",
      status: "in_progress",
      priority: "high",
      due_date: "2026-01-09",
      is_overdue: true,
    });
    const pending = createTask("t2", {
      title: "Tarefa pendente",
      status: "todo",
      priority: "medium",
      due_date: "2026-01-12",
    });
    const dashboardData = createDashboard({
      stats: {
        total_projects: 1,
        active_projects: 1,
        completed_projects: 0,
        todo_tasks: 1,
        in_progress_tasks: 1,
        done_tasks: 0,
        overdue_tasks: 1,
      },
      in_progress_tasks: [urgent],
      todo_tasks: [pending],
    });
    const { props } = renderHome({ dashboardData });

    expect(screen.queryByText("2 tarefas em aberto")).toBeNull();
    expect(screen.getByText("Tarefa urgente")).toBeTruthy();
    expect(screen.getByText("Tarefa pendente")).toBeTruthy();
    expect(screen.getByText("Atrasada · 09/01/2026")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Abrir tarefas/ }));
    expect(props.onOpenDashboard).toHaveBeenCalledOnce();
  });

  it("shows only the three most recently updated projects", () => {
    const projects = [
      createProject("p1", { name: "Projeto Antigo", updated_at: "2026-01-01 10:00:00" }),
      createProject("p2", {
        name: "Projeto Recente",
        status: "paused",
        updated_at: "2026-01-10 10:00:00",
      }),
      createProject("p3", { name: "Projeto Médio", updated_at: "2026-01-05 10:00:00" }),
      createProject("p4", { name: "Projeto Mais Novo", updated_at: "2026-01-11 10:00:00" }),
    ];
    const { props } = renderHome({ projects });

    expect(screen.queryByText("Projeto Antigo")).toBeNull();
    expect(screen.getByText("Projeto Recente")).toBeTruthy();
    expect(screen.getByText("Pausado")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Abrir projeto Projeto Mais Novo" }));
    expect(props.onOpenProject).toHaveBeenCalledWith("p4");
  });

  it("guides the user through empty states", () => {
    const { props } = renderHome();

    expect(screen.getByText("Nenhuma nota aberta recentemente.")).toBeTruthy();
    expect(screen.getByText("Nenhuma nota marcada como favorita.")).toBeTruthy();
    expect(screen.getByText("Nenhuma tarefa em aberto.")).toBeTruthy();
    expect(screen.getByText("Nenhum projeto criado ainda.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Criar primeira nota" }));
    expect(props.onCreateNote).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Criar projeto" }));
    expect(props.onCreateProject).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Explorar notas" }));
    expect(props.onOpenAllNotes).toHaveBeenCalledOnce();
  });

  it("renders loading states for each data source", () => {
    renderHome({
      recentLoading: true,
      notesLoading: true,
      projectsLoading: true,
      dashboardLoading: true,
      dashboardData: null,
    });

    expect(screen.getByText("Carregando notas recentes...")).toBeTruthy();
    expect(screen.getByText("Carregando notas...")).toBeTruthy();
    expect(screen.getByText("Carregando tarefas...")).toBeTruthy();
    expect(screen.getByText("Carregando projetos...")).toBeTruthy();
  });

  it("renders section errors without hiding the rest of the page", () => {
    renderHome({
      recentError: "Falha ao carregar recentes",
      notesError: "Falha ao carregar notas",
      dashboardData: null,
      dashboardError: "Falha ao carregar tarefas",
      projectsError: "Falha ao carregar projetos",
    });

    expect(screen.getByText("Falha ao carregar recentes")).toBeTruthy();
    expect(screen.getByText("Falha ao carregar notas")).toBeTruthy();
    expect(screen.getByText("Falha ao carregar tarefas")).toBeTruthy();
    expect(screen.getByText("Falha ao carregar projetos")).toBeTruthy();
  });
});
