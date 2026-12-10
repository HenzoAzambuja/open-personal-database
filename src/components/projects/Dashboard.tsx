import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListTodo,
  Plus,
} from "lucide-react";
import { formatDateTimeLabel } from "../../lib/taskMetrics";
import { taskService } from "../../services/taskService";
import type {
  DashboardData,
  RecentActivity,
  Task,
  TaskInput,
  TaskStatus,
} from "../../types/models";
import { TaskForm } from "../tasks/TaskForm";
import { TaskList } from "../tasks/TaskList";
import { DashboardStats } from "./DashboardStats";
import { ProjectCard } from "./ProjectCard";

interface DashboardProps {
  data: DashboardData | null;
  isLoading: boolean;
  error: string | null;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onRefresh: () => Promise<unknown>;
}

type TaskBucket = "overdue" | "in_progress" | "todo" | "done";

function activityLabel(activity: RecentActivity): string {
  switch (activity.kind) {
    case "project_updated":
      return "Projeto atualizado";
    case "task_created":
      return "Tarefa criada";
    case "task_completed":
      return "Tarefa concluída";
  }
}

export function Dashboard({
  data,
  isLoading,
  error,
  onOpenProject,
  onCreateProject,
  onRefresh,
}: DashboardProps) {
  const [bucket, setBucket] = useState<TaskBucket>("overdue");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  if (isLoading && !data) {
    return <div className="loading-state">Carregando visão geral...</div>;
  }

  if (!data) {
    return (
      <section className="dashboard-page">
        <p className="task-form-error" role="alert">
          {error || "Não foi possível carregar o Dashboard."}
        </p>
      </section>
    );
  }

  const bucketTasks: Record<TaskBucket, { label: string; items: Task[]; empty: string }> = {
    overdue: {
      label: "Atrasadas",
      items: data.overdue_tasks,
      empty: "Nenhuma tarefa atrasada no momento.",
    },
    in_progress: {
      label: "Em andamento",
      items: data.in_progress_tasks,
      empty: "Nenhuma tarefa em andamento.",
    },
    todo: {
      label: "Pendentes",
      items: data.todo_tasks,
      empty: "Nenhuma tarefa pendente.",
    },
    done: {
      label: "Recentemente concluídas",
      items: data.recent_done_tasks,
      empty: "Nenhuma tarefa concluída recentemente.",
    },
  };

  const activeBucket = bucketTasks[bucket];

  const handleStatusChange = async (task: Task, status: TaskStatus) => {
    setLocalError(null);
    try {
      await taskService.updateStatus(task.id, status);
      await onRefresh();
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const handleSaveTask = async (input: TaskInput) => {
    if (!selectedTask) return;
    await taskService.update(selectedTask.id, input);
    await onRefresh();
  };

  const handleDeleteTask = async (task: Task): Promise<boolean> => {
    if (!window.confirm(`Excluir a tarefa "${task.title}"?`)) {
      return false;
    }
    setLocalError(null);
    try {
      await taskService.delete(task.id);
      await onRefresh();
      return true;
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  };

  return (
    <section className="dashboard-page" aria-labelledby="dashboard-title">
      <header className="dashboard-header">
        <div>
          <span className="eyebrow">VISÃO GERAL</span>
          <h2 id="dashboard-title">Dashboard de Projetos e Tarefas</h2>
          <p>Acompanhe o andamento dos projetos, prazos e atividades registradas no SQLite.</p>
        </div>
        <button
          type="button"
          className="settings-primary-button"
          onClick={onCreateProject}
        >
          <Plus size={15} />
          Novo projeto
        </button>
      </header>

      {(error || localError) && (
        <p className="task-form-error" role="alert">
          {localError || error}
        </p>
      )}

      <DashboardStats stats={data.stats} />

      <section className="dashboard-section" aria-labelledby="active-projects-heading">
        <div className="section-bar">
          <div>
            <h3 id="active-projects-heading">Projetos em destaque</h3>
            <span>
              {data.active_projects.length}{" "}
              {data.active_projects.length === 1 ? "projeto ativo" : "projetos ativos"}
            </span>
          </div>
        </div>

        {data.active_projects.length === 0 ? (
          <div className="dashboard-empty-card">
            <FolderKanban size={20} aria-hidden="true" />
            <div>
              <strong>Nenhum projeto ativo no momento</strong>
              <p>Crie um projeto para organizar notas, tarefas e acompanhar o progresso.</p>
            </div>
            <button type="button" className="subtle-button" onClick={onCreateProject}>
              <Plus size={14} />
              Criar projeto
            </button>
          </div>
        ) : (
          <div className="project-cards-grid">
            {data.active_projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpenProject={onOpenProject}
              />
            ))}
          </div>
        )}
      </section>

      <div className="dashboard-lower-grid">
        <section className="dashboard-section" aria-labelledby="dashboard-tasks-heading">
          <div className="section-bar">
            <div>
              <h3 id="dashboard-tasks-heading">Tarefas</h3>
              <span>Abra uma tarefa para editar ou acesse o projeto de origem</span>
            </div>
          </div>

          <div className="task-bucket-tabs" role="tablist" aria-label="Categorias de tarefas">
            <button
              type="button"
              role="tab"
              aria-selected={bucket === "overdue"}
              className={bucket === "overdue" ? "tab-active" : ""}
              onClick={() => setBucket("overdue")}
            >
              <AlertTriangle size={13} aria-hidden="true" />
              <span>Atrasadas</span>
              <small>{data.overdue_tasks.length}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bucket === "in_progress"}
              className={bucket === "in_progress" ? "tab-active" : ""}
              onClick={() => setBucket("in_progress")}
            >
              <Clock size={13} aria-hidden="true" />
              <span>Em andamento</span>
              <small>{data.in_progress_tasks.length}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bucket === "todo"}
              className={bucket === "todo" ? "tab-active" : ""}
              onClick={() => setBucket("todo")}
            >
              <ListTodo size={13} aria-hidden="true" />
              <span>Pendentes</span>
              <small>{data.todo_tasks.length}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bucket === "done"}
              className={bucket === "done" ? "tab-active" : ""}
              onClick={() => setBucket("done")}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>Concluídas</span>
              <small>{data.recent_done_tasks.length}</small>
            </button>
          </div>

          <TaskList
            tasks={activeBucket.items}
            emptyMessage={activeBucket.empty}
            showProjectLink
            onOpenTask={(task) => setSelectedTask(task)}
            onOpenProject={onOpenProject}
            onStatusChange={(task, status) => void handleStatusChange(task, status)}
            onDelete={(task) => {
              void handleDeleteTask(task);
            }}
          />
        </section>

        <section className="dashboard-section" aria-labelledby="recent-activities-heading">
          <div className="section-bar">
            <div>
              <h3 id="recent-activities-heading">Atividades recentes</h3>
              <span>Atualizações de projetos e tarefas</span>
            </div>
          </div>

          {data.recent_activities.length === 0 ? (
            <p className="panel-empty">Nenhuma atividade registrada até o momento.</p>
          ) : (
            <div className="activity-list">
              {data.recent_activities.map((activity) => (
                <button
                  type="button"
                  key={`${activity.kind}-${activity.entity_id}-${activity.timestamp}`}
                  className="activity-row"
                  onClick={() => onOpenProject(activity.project_id)}
                >
                  <span className={`activity-icon activity-kind-${activity.kind}`} aria-hidden="true">
                    <Activity size={13} />
                  </span>
                  <div className="activity-copy">
                    <strong>{activity.title}</strong>
                    <span>
                      {activityLabel(activity)} • {activity.project_name}
                    </span>
                  </div>
                  <time>{formatDateTimeLabel(activity.timestamp)}</time>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <TaskForm
        isOpen={selectedTask !== null}
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onSave={handleSaveTask}
        onDelete={selectedTask ? handleDeleteTask : undefined}
        onOpenProject={onOpenProject}
      />
    </section>
  );
}
