import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Clock,
  FolderCheck,
  FolderKanban,
  Layers,
} from "lucide-react";
import type { DashboardStats as DashboardStatsModel } from "../../types/models";

interface DashboardStatsProps {
  stats: DashboardStatsModel;
}

export function DashboardStats({ stats }: DashboardStatsProps) {
  const items = [
    {
      label: "Total de projetos",
      value: stats.total_projects,
      icon: Layers,
      tone: "neutral",
    },
    {
      label: "Projetos ativos",
      value: stats.active_projects,
      icon: FolderKanban,
      tone: "accent",
    },
    {
      label: "Projetos concluídos",
      value: stats.completed_projects,
      icon: FolderCheck,
      tone: "success",
    },
    {
      label: "Tarefas pendentes",
      value: stats.todo_tasks,
      icon: CircleDashed,
      tone: "neutral",
    },
    {
      label: "Em andamento",
      value: stats.in_progress_tasks,
      icon: Clock,
      tone: "accent",
    },
    {
      label: "Tarefas concluídas",
      value: stats.done_tasks,
      icon: CheckCircle2,
      tone: "success",
    },
    {
      label: "Tarefas atrasadas",
      value: stats.overdue_tasks,
      icon: AlertTriangle,
      tone: stats.overdue_tasks > 0 ? "danger" : "neutral",
    },
  ] as const;

  return (
    <section className="dashboard-stats" aria-label="Resumo geral">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <article key={item.label} className={`stat-card stat-tone-${item.tone}`}>
            <div className="stat-card-header">
              <span>{item.label}</span>
              <Icon size={15} aria-hidden="true" />
            </div>
            <strong>{item.value}</strong>
          </article>
        );
      })}
    </section>
  );
}
