import { clampProgress, formatProgressPercent } from "../../lib/taskMetrics";

interface ProjectProgressProps {
  completedTasks: number;
  totalTasks: number;
  progressPercent: number;
  compact?: boolean;
}

export function ProjectProgress({
  completedTasks,
  totalTasks,
  progressPercent,
  compact = false,
}: ProjectProgressProps) {
  const clamped = clampProgress(progressPercent);
  const label = formatProgressPercent(clamped);

  return (
    <div className={`project-progress ${compact ? "project-progress-compact" : ""}`}>
      <div className="project-progress-meta">
        <span>
          {completedTasks}/{totalTasks} {totalTasks === 1 ? "tarefa" : "tarefas"}
        </span>
        <strong>{label}</strong>
      </div>
      <div
        className="project-progress-track"
        role="progressbar"
        aria-label="Progresso das tarefas do projeto"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped)}
      >
        <div className="project-progress-fill" style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}
