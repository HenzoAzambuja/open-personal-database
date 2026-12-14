import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "../src/components/projects/Dashboard";
import { ProjectDetails } from "../src/components/projects/ProjectDetails";
import { ProjectEditDialog } from "../src/components/projects/ProjectEditDialog";
import { TaskForm } from "../src/components/tasks/TaskForm";
import type { DashboardData, Note, ProjectSummary, Task } from "../src/types/models";

const { projectDetailsMock } = vi.hoisted(() => ({ projectDetailsMock: vi.fn() }));
vi.mock("../src/hooks/useProjectDetails", () => ({ useProjectDetails: projectDetailsMock }));
vi.mock("../src/services/taskService", () => ({
  taskService: { updateStatus: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const task: Task = {
  id: "task-1", project_id: "project-1", project_name: "Projeto Alfa", title: "Revisar dados",
  description: null, status: "todo", priority: "high", due_date: null, is_overdue: false,
  created_at: "2025-01-01 10:00:00", updated_at: "2025-01-01 10:00:00", completed_at: null,
};

const note: Note = {
  id: "note-1", folder_id: null, title: "Plano técnico", content: "Conteúdo", is_favorite: false,
  created_at: "2025-01-01 10:00:00", updated_at: "2025-01-02 10:00:00",
};

const project: ProjectSummary = {
  id: "project-1", name: "Projeto Alfa", description: "Descrição do projeto", status: "active",
  created_at: "2025-01-01 10:00:00", updated_at: "2025-01-02 10:00:00",
  total_tasks: 1, completed_tasks: 0, overdue_tasks: 0, progress_percent: 0,
};

const dashboardData: DashboardData = {
  stats: { total_projects: 1, active_projects: 1, completed_projects: 0, todo_tasks: 1, in_progress_tasks: 0, done_tasks: 0, overdue_tasks: 0 },
  active_projects: [project], in_progress_tasks: [], todo_tasks: [task], overdue_tasks: [], recent_done_tasks: [],
  recent_activities: [{ kind: "task_created", entity_id: task.id, title: task.title, project_id: project.id, project_name: project.name, timestamp: task.created_at }],
};

describe("Dashboard", () => {
  it("renders project data and routes activity clicks to the project", () => {
    const onOpenProject = vi.fn();
    render(<Dashboard data={dashboardData} isLoading={false} error={null} onOpenProject={onOpenProject} onCreateProject={vi.fn()} onRefresh={vi.fn()} />);
    expect(screen.getByText("Projeto Alfa")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Revisar dados/ }));
    expect(onOpenProject).toHaveBeenCalledWith("project-1");
  });

  it("shows empty states and changes the visible task bucket", () => {
    const emptyData = { ...dashboardData, active_projects: [], todo_tasks: [], recent_activities: [] };
    render(<Dashboard data={emptyData} isLoading={false} error={null} onOpenProject={vi.fn()} onCreateProject={vi.fn()} onRefresh={vi.fn()} />);
    expect(screen.getByText("Nenhum projeto ativo no momento")).toBeTruthy();
    expect(screen.getByText("Nenhuma atividade registrada até o momento.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Pendentes/ }));
    expect(screen.getByText("Nenhuma tarefa pendente.")).toBeTruthy();
  });
});

describe("ProjectDetails", () => {
  const details = {
    summary: project, tasks: [task], notes: [note], isLoading: false, error: null,
    reload: vi.fn(), createTask: vi.fn(), updateTask: vi.fn(), changeTaskStatus: vi.fn(), deleteTask: vi.fn(),
  };

  it("renders project and associated note and selects that note", () => {
    projectDetailsMock.mockReturnValue(details);
    const onSelectNote = vi.fn();
    render(<ProjectDetails projectId={project.id} onBackToDashboard={vi.fn()} onSelectNote={onSelectNote} onUpdateProject={vi.fn()} onDeleteProject={vi.fn()} onDataChanged={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Projeto Alfa" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Plano técnico/ }));
    expect(onSelectNote).toHaveBeenCalledWith("note-1");
  });

  it("validates project name and saves edits", async () => {
    projectDetailsMock.mockReturnValue(details);
    const onUpdateProject = vi.fn().mockResolvedValue(undefined);
    render(<ProjectDetails projectId={project.id} onBackToDashboard={vi.fn()} onSelectNote={vi.fn()} onUpdateProject={onUpdateProject} onDeleteProject={vi.fn()} onDataChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar projeto" }));
    fireEvent.change(screen.getByLabelText("Nome do projeto *"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar projeto" }));
    expect(await screen.findByText("O nome do projeto não pode ficar vazio.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nome do projeto *"), { target: { value: "Projeto Renomeado" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar projeto" }));
    await waitFor(() => expect(onUpdateProject).toHaveBeenCalledWith(expect.objectContaining({ name: "Projeto Renomeado" })));
  });

  it("opens the existing task form when the command palette requests a new task", () => {
    projectDetailsMock.mockReturnValue(details);
    const props = {
      projectId: project.id,
      onBackToDashboard: vi.fn(),
      onSelectNote: vi.fn(),
      onUpdateProject: vi.fn(),
      onDeleteProject: vi.fn(),
      onDataChanged: vi.fn(),
    };
    const view = render(<ProjectDetails {...props} taskCreationSignal={0} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    view.rerender(<ProjectDetails {...props} taskCreationSignal={1} />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Criar tarefa" })).toBeTruthy();
  });
});

describe("TaskForm", () => {
  it("validates empty titles and submits normalized task data", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TaskForm isOpen task={null} onClose={vi.fn()} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "Criar tarefa" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: "  Preparar release  " } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "  checklist  " } });
    fireEvent.click(screen.getByRole("button", { name: "Criar tarefa" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ title: "Preparar release", description: "checklist", status: "todo", priority: "medium", due_date: null }));
  });

  it("loads editing values and keeps the form open when save fails", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("Falha de persistência"));
    render(<TaskForm isOpen task={task} onClose={vi.fn()} onSave={onSave} />);
    expect(screen.getByLabelText("Título *")).toHaveProperty("value", task.title);
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Falha de persistência")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("submits edited task values and closes after success", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<TaskForm isOpen task={task} onClose={onClose} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: "Tarefa atualizada" } });
    fireEvent.change(screen.getByLabelText("Prioridade"), { target: { value: "low" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ title: "Tarefa atualizada", description: null, status: "todo", priority: "low", due_date: null }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("ProjectEditDialog", () => {
  it("validates the name and handles save errors before confirming the project update", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Falha ao atualizar")).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(<ProjectEditDialog project={project} onClose={onClose} onSave={onSave} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Nome do projeto *")));
    fireEvent.change(screen.getByLabelText("Nome do projeto *"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar projeto" }));
    expect(await screen.findByText("O nome do projeto não pode ficar vazio.")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Nome do projeto *"), { target: { value: "Projeto Beta" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "paused" } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "  Novo objetivo  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar projeto" }));
    expect(await screen.findByText("Falha ao atualizar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar projeto" }));
    await waitFor(() => expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({
      name: "Projeto Beta", status: "paused", description: "Novo objetivo",
    })));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("supports Escape and cancellation", () => {
    const onClose = vi.fn();
    render(<ProjectEditDialog project={project} onClose={onClose} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledOnce();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
