import type { ProjectStatus, Task, TaskPriority, TaskStatus } from "../types/models";

export type TaskSortField = "default" | "due_date" | "priority";

export interface TaskFilterState {
  status: TaskStatus | "all";
  priority: TaskPriority | "all";
  sortBy: TaskSortField;
}

export const defaultTaskFilters: TaskFilterState = {
  status: "all",
  priority: "all",
  sortBy: "default",
};

const priorityWeight: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const statusWeight: Record<TaskStatus, number> = {
  in_progress: 0,
  todo: 1,
  done: 2,
};

export const projectStatusLabels: Record<ProjectStatus, string> = {
  active: "Ativo",
  paused: "Pausado",
  completed: "Concluído",
  archived: "Arquivado",
};

export const taskStatusLabels: Record<TaskStatus, string> = {
  todo: "Pendente",
  in_progress: "Em andamento",
  done: "Concluída",
};

export const taskPriorityLabels: Record<TaskPriority, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function formatProgressPercent(value: number): string {
  const clamped = clampProgress(value);
  return Number.isInteger(clamped) ? `${clamped}%` : `${clamped.toFixed(1)}%`;
}

export function formatDateLabel(value: string | null | undefined): string {
  if (!value) return "Sem prazo";
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch;
    return `${day}/${month}/${year}`;
  }
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("pt-BR");
}

export function formatDateTimeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

export function filterAndSortTasks(tasks: Task[], filters: TaskFilterState): Task[] {
  const filtered = tasks.filter((task) => {
    if (filters.status !== "all" && task.status !== filters.status) return false;
    if (filters.priority !== "all" && task.priority !== filters.priority) return false;
    return true;
  });

  if (filters.sortBy === "default") {
    return [...filtered].sort((left, right) => {
      const statusDiff = statusWeight[left.status] - statusWeight[right.status];
      if (statusDiff !== 0) return statusDiff;
      return compareByDueDate(left, right) || compareByPriority(left, right);
    });
  }

  if (filters.sortBy === "due_date") {
    return [...filtered].sort((left, right) => {
      const dueDiff = compareByDueDate(left, right);
      if (dueDiff !== 0) return dueDiff;
      return compareByPriority(left, right);
    });
  }

  return [...filtered].sort((left, right) => {
    const priorityDiff = compareByPriority(left, right);
    if (priorityDiff !== 0) return priorityDiff;
    return compareByDueDate(left, right);
  });
}

function compareByDueDate(left: Task, right: Task): number {
  if (left.due_date && right.due_date) {
    return left.due_date.localeCompare(right.due_date);
  }
  if (left.due_date) return -1;
  if (right.due_date) return 1;
  return 0;
}

function compareByPriority(left: Task, right: Task): number {
  return priorityWeight[left.priority] - priorityWeight[right.priority];
}
