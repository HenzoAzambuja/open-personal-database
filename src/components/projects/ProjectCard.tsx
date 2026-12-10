import { AlertTriangle, Clock3, FolderKanban } from "lucide-react";
import { formatDateTimeLabel, projectStatusLabels } from "../../lib/taskMetrics";
import type { ProjectSummary } from "../../types/models";
import { ProjectProgress } from "./ProjectProgress";

interface ProjectCardProps {
  project: ProjectSummary;
  onOpenProject: (id: string) => void;
}

export function ProjectCard({ project, onOpenProject }: ProjectCardProps) {
  return (
    <button
      type="button"
      className="project-card"
      onClick={() => onOpenProject(project.id)}
      aria-label={`Abrir projeto ${project.name}`}
    >
      <div className="project-card-top">
        <span className="project-card-icon" aria-hidden="true">
          <FolderKanban size={16} />
        </span>
        <span className={`status-badge status-project-${project.status}`}>
          {projectStatusLabels[project.status]}
        </span>
      </div>

      <h3 className="project-card-title">{project.name}</h3>
      <p className="project-card-description">
        {project.description?.trim() || "Sem descrição definida."}
      </p>

      <ProjectProgress
        completedTasks={project.completed_tasks}
        totalTasks={project.total_tasks}
        progressPercent={project.progress_percent}
        compact
      />

      <div className="project-card-footer">
        <span className="project-card-updated">
          <Clock3 size={12} aria-hidden="true" />
          {formatDateTimeLabel(project.updated_at)}
        </span>
        {project.overdue_tasks > 0 && (
          <span className="overdue-pill">
            <AlertTriangle size={12} aria-hidden="true" />
            {project.overdue_tasks} {project.overdue_tasks === 1 ? "atrasada" : "atrasadas"}
          </span>
        )}
      </div>
    </button>
  );
}
