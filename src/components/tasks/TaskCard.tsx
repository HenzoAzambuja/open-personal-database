import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  FolderKanban,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  formatDateLabel,
  taskPriorityLabels,
  taskStatusLabels,
} from "../../lib/taskMetrics";
import type { Task, TaskStatus } from "../../types/models";

interface TaskCardProps {
  task: Task;
  showProjectLink?: boolean;
  onOpenTask: (task: Task) => void;
  onOpenProject?: (projectId: string) => void;
  onStatusChange: (task: Task, status: TaskStatus) => void;
  onDelete: (task: Task) => void;
}

export function TaskCard({
  task,
  showProjectLink = false,
  onOpenTask,
  onOpenProject,
  onStatusChange,
  onDelete,
}: TaskCardProps) {
  const isDone = task.status === "done";
  const nextToggleStatus: TaskStatus = isDone ? "todo" : "done";

  return (
    <article className={`task-card ${isDone ? "task-card-done" : ""} ${task.is_overdue ? "task-card-overdue" : ""}`}>
      <button
        type="button"
        className="task-toggle-button"
        onClick={() => onStatusChange(task, nextToggleStatus)}
        aria-label={isDone ? `Reabrir tarefa ${task.title}` : `Concluir tarefa ${task.title}`}
        title={isDone ? "Marcar como pendente" : "Concluir tarefa"}
      >
        {isDone ? (
          <CheckCircle2 size={17} />
        ) : task.status === "in_progress" ? (
          <Clock size={17} />
        ) : (
          <Circle size={17} />
        )}
      </button>

      <div className="task-card-body">
        <div className="task-card-header">
          <button
            type="button"
            className="task-title-button"
            onClick={() => onOpenTask(task)}
          >
            {task.title}
          </button>
          <span className={`priority-badge priority-${task.priority}`}>
            {taskPriorityLabels[task.priority]}
          </span>
        </div>

        {task.description && (
          <p className="task-card-description">{task.description}</p>
        )}

        <div className="task-card-meta">
          <span className={`status-badge status-task-${task.status}`}>
            {taskStatusLabels[task.status]}
          </span>

          {task.due_date && (
            <span className={`task-due-badge ${task.is_overdue ? "task-due-overdue" : ""}`}>
              {task.is_overdue ? (
                <AlertTriangle size={12} aria-hidden="true" />
              ) : (
                <Calendar size={12} aria-hidden="true" />
              )}
              {task.is_overdue ? "Atrasada • " : "Prazo: "}
              {formatDateLabel(task.due_date)}
            </span>
          )}

          {showProjectLink && onOpenProject && (
            <button
              type="button"
              className="task-project-link"
              onClick={() => onOpenProject(task.project_id)}
              title={`Abrir projeto ${task.project_name}`}
            >
              <FolderKanban size={12} aria-hidden="true" />
              <span>{task.project_name}</span>
            </button>
          )}
        </div>
      </div>

      <div className="task-card-actions">
        <select
          aria-label={`Alterar status de ${task.title}`}
          className="task-status-select"
          value={task.status}
          onChange={(event) => onStatusChange(task, event.target.value as TaskStatus)}
        >
          <option value="todo">Pendente</option>
          <option value="in_progress">Em andamento</option>
          <option value="done">Concluída</option>
        </select>

        <button
          type="button"
          className="icon-button"
          title="Editar tarefa"
          aria-label={`Editar tarefa ${task.title}`}
          onClick={() => onOpenTask(task)}
        >
          <Pencil size={14} />
        </button>

        <button
          type="button"
          className="icon-button danger-icon"
          title="Excluir tarefa"
          aria-label={`Excluir tarefa ${task.title}`}
          onClick={() => onDelete(task)}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </article>
  );
}
