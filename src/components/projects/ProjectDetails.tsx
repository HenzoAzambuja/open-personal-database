import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  FileText,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useProjectDetails } from "../../hooks/useProjectDetails";
import {
  defaultTaskFilters,
  filterAndSortTasks,
  formatDateTimeLabel,
  projectStatusLabels,
  type TaskFilterState,
} from "../../lib/taskMetrics";
import type { Project, ProjectStatus, Task, TaskInput, TaskStatus } from "../../types/models";
import { TaskFilters } from "../tasks/TaskFilters";
import { TaskForm } from "../tasks/TaskForm";
import { TaskList } from "../tasks/TaskList";
import { ProjectProgress } from "./ProjectProgress";

interface ProjectDetailsProps {
  projectId: string;
  onBackToDashboard: () => void;
  onSelectNote: (noteId: string) => void;
  onUpdateProject: (project: Project) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onDataChanged: () => Promise<void>;
  taskIdToOpen?: string | null;
  taskCreationSignal?: number;
  onTaskOpened?: (taskId: string) => void;
}

export function ProjectDetails({
  projectId,
  onBackToDashboard,
  onSelectNote,
  onUpdateProject,
  onDeleteProject,
  onDataChanged,
  taskIdToOpen = null,
  taskCreationSignal = 0,
  onTaskOpened,
}: ProjectDetailsProps) {
  const details = useProjectDetails(projectId);
  const [filters, setFilters] = useState<TaskFilterState>(defaultTaskFilters);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [isEditingProject, setIsEditingProject] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>("active");
  const [projectError, setProjectError] = useState<string | null>(null);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const handledTaskCreationSignalRef = useRef(taskCreationSignal);

  useEffect(() => {
    if (taskCreationSignal === handledTaskCreationSignalRef.current) return;
    handledTaskCreationSignalRef.current = taskCreationSignal;
    setEditingTask(null);
    setTaskModalOpen(true);
  }, [taskCreationSignal]);

  useEffect(() => {
    setFilters(defaultTaskFilters);
    setTaskModalOpen(false);
    setEditingTask(null);
    setIsEditingProject(false);
    setProjectError(null);
  }, [projectId]);

  useEffect(() => {
    if (!taskIdToOpen) return;
    const task = details.tasks.find((item) => item.id === taskIdToOpen);
    if (!task) return;
    setEditingTask(task);
    setTaskModalOpen(true);
    onTaskOpened?.(task.id);
  }, [details.tasks, onTaskOpened, taskIdToOpen]);

  useEffect(() => {
    if (!details.summary) return;
    setProjectName(details.summary.name);
    setProjectDescription(details.summary.description ?? "");
    setProjectStatus(details.summary.status);
  }, [details.summary]);

  const filteredTasks = useMemo(
    () => filterAndSortTasks(details.tasks, filters),
    [details.tasks, filters],
  );

  const openCreateTask = () => {
    setEditingTask(null);
    setTaskModalOpen(true);
  };

  const openEditTask = (task: Task) => {
    setEditingTask(task);
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (input: TaskInput) => {
    if (editingTask) {
      await details.updateTask(editingTask.id, input);
    } else {
      await details.createTask(input);
    }
    await onDataChanged();
  };

  const handleStatusChange = async (task: Task, status: TaskStatus) => {
    try {
      await details.changeTaskStatus(task.id, status);
      await onDataChanged();
      setProjectError(null);
    } catch (reason) {
      setProjectError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const handleDeleteTask = async (task: Task): Promise<boolean> => {
    if (!window.confirm(`Excluir a tarefa "${task.title}"?`)) {
      return false;
    }
    try {
      await details.deleteTask(task.id);
      await onDataChanged();
      setProjectError(null);
      return true;
    } catch (reason) {
      setProjectError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  };

  const handleSaveProject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!details.summary) return;
    const trimmedName = projectName.trim();
    if (!trimmedName) {
      setProjectError("O nome do projeto não pode ficar vazio.");
      return;
    }

    setIsSavingProject(true);
    setProjectError(null);
    try {
      await onUpdateProject({
        id: details.summary.id,
        name: trimmedName,
        description: projectDescription.trim() || null,
        status: projectStatus,
        created_at: details.summary.created_at,
        updated_at: details.summary.updated_at,
      });
      await Promise.all([details.reload(), onDataChanged()]);
      setIsEditingProject(false);
    } catch (reason) {
      setProjectError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!details.summary) return;
    if (
      !window.confirm(
        `Excluir o projeto "${details.summary.name}"? As tarefas vinculadas também serão removidas, mas as notas serão preservadas.`,
      )
    ) {
      return;
    }
    try {
      await onDeleteProject(details.summary.id);
      await onDataChanged();
    } catch (reason) {
      setProjectError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  if (details.isLoading && !details.summary) {
    return <div className="loading-state">Carregando projeto...</div>;
  }

  if (!details.summary) {
    return (
      <section className="dashboard-page">
        <button type="button" className="subtle-button" onClick={onBackToDashboard}>
          <ArrowLeft size={14} />
          Voltar ao Dashboard
        </button>
        <p className="panel-empty" role="alert">
          {details.error || "Projeto não encontrado."}
        </p>
      </section>
    );
  }

  const project = details.summary;

  return (
    <section className="project-details-page" aria-labelledby="project-details-title">
      <div className="project-details-topbar">
        <button type="button" className="subtle-button" onClick={onBackToDashboard}>
          <ArrowLeft size={14} />
          Voltar ao Dashboard
        </button>
        <div className="project-details-actions">
          <button
            type="button"
            className="settings-secondary-button"
            onClick={() => {
              setIsEditingProject((current) => !current);
              setProjectError(null);
            }}
          >
            <Pencil size={14} />
            {isEditingProject ? "Cancelar edição" : "Editar projeto"}
          </button>
          <button
            type="button"
            className="danger-button"
            onClick={() => void handleDeleteProject()}
          >
            <Trash2 size={14} />
            Excluir projeto
          </button>
        </div>
      </div>

      {(details.error || projectError) && (
        <p className="task-form-error" role="alert">
          {projectError || details.error}
        </p>
      )}

      <header className="project-hero-card">
        {isEditingProject ? (
          <form className="project-edit-form" onSubmit={(event) => void handleSaveProject(event)}>
            <div className="project-edit-grid">
              <label className="form-field">
                <span>Nome do projeto *</span>
                <input
                  type="text"
                  value={projectName}
                  onChange={(event) => setProjectName(event.target.value)}
                  disabled={isSavingProject}
                />
              </label>
              <label className="form-field">
                <span>Status</span>
                <select
                  value={projectStatus}
                  onChange={(event) => setProjectStatus(event.target.value as ProjectStatus)}
                  disabled={isSavingProject}
                >
                  <option value="active">Ativo</option>
                  <option value="paused">Pausado</option>
                  <option value="completed">Concluído</option>
                  <option value="archived">Arquivado</option>
                </select>
              </label>
            </div>
            <label className="form-field">
              <span>Descrição</span>
              <textarea
                rows={2}
                value={projectDescription}
                onChange={(event) => setProjectDescription(event.target.value)}
                disabled={isSavingProject}
                placeholder="Resumo do objetivo deste projeto..."
              />
            </label>
            <div className="project-edit-actions">
              <button
                type="submit"
                className="settings-primary-button"
                disabled={isSavingProject}
              >
                {isSavingProject ? "Salvando..." : "Salvar projeto"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="project-hero-header">
              <div className="project-hero-title-group">
                <div className="project-hero-eyebrow">
                  <FolderKanban size={15} aria-hidden="true" />
                  <span className="eyebrow">DETALHES DO PROJETO</span>
                  <span className={`status-badge status-project-${project.status}`}>
                    {projectStatusLabels[project.status]}
                  </span>
                </div>
                <h2 id="project-details-title">{project.name}</h2>
                <p className="project-hero-description">
                  {project.description?.trim() || "Nenhuma descrição informada para este projeto."}
                </p>
              </div>
            </div>

            <div className="project-hero-metrics">
              <ProjectProgress
                completedTasks={project.completed_tasks}
                totalTasks={project.total_tasks}
                progressPercent={project.progress_percent}
              />
              <dl className="project-dates">
                <div>
                  <dt>
                    <CalendarClock size={12} aria-hidden="true" /> Criado em
                  </dt>
                  <dd>{formatDateTimeLabel(project.created_at)}</dd>
                </div>
                <div>
                  <dt>
                    <CalendarClock size={12} aria-hidden="true" /> Última atualização
                  </dt>
                  <dd>{formatDateTimeLabel(project.updated_at)}</dd>
                </div>
              </dl>
            </div>
          </>
        )}
      </header>

      <div className="project-details-columns">
        <section className="dashboard-section" aria-labelledby="project-tasks-heading">
          <div className="section-bar">
            <div>
              <h3 id="project-tasks-heading">Tarefas do projeto</h3>
              <span>
                {filteredTasks.length} de {details.tasks.length}{" "}
                {details.tasks.length === 1 ? "tarefa" : "tarefas"}
              </span>
            </div>
            <button
              type="button"
              className="settings-primary-button"
              onClick={openCreateTask}
            >
              <Plus size={14} />
              Nova tarefa
            </button>
          </div>

          <TaskFilters filters={filters} onChange={setFilters} />

          <TaskList
            tasks={filteredTasks}
            emptyMessage={
              details.tasks.length === 0
                ? "Nenhuma tarefa criada neste projeto ainda."
                : "Nenhuma tarefa corresponde aos filtros selecionados."
            }
            onOpenTask={openEditTask}
            onStatusChange={(task, status) => void handleStatusChange(task, status)}
            onDelete={(task) => {
              void handleDeleteTask(task);
            }}
          />
        </section>

        <aside className="dashboard-section related-notes-section" aria-labelledby="project-notes-heading">
          <div className="section-bar">
            <div>
              <h3 id="project-notes-heading">Notas relacionadas</h3>
              <span>
                {details.notes.length} {details.notes.length === 1 ? "nota" : "notas"}
              </span>
            </div>
          </div>

          {details.notes.length === 0 ? (
            <p className="panel-empty">
              Nenhuma nota vinculada a este projeto. Associe notas diretamente no editor.
            </p>
          ) : (
            <div className="related-notes-list">
              {details.notes.map((note) => (
                <button
                  type="button"
                  key={note.id}
                  className="related-note-card"
                  onClick={() => onSelectNote(note.id)}
                >
                  <FileText size={15} aria-hidden="true" />
                  <div>
                    <strong>{note.title || "Sem título"}</strong>
                    <span>Atualizada em {formatDateTimeLabel(note.updated_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>

      <TaskForm
        isOpen={taskModalOpen}
        task={editingTask}
        projectName={project.name}
        onClose={() => setTaskModalOpen(false)}
        onSave={handleSaveTask}
        onDelete={editingTask ? handleDeleteTask : undefined}
      />
    </section>
  );
}
