import type { TaskFilterState, TaskSortField } from "../../lib/taskMetrics";
import type { TaskPriority, TaskStatus } from "../../types/models";

interface TaskFiltersProps {
  filters: TaskFilterState;
  onChange: (next: TaskFilterState) => void;
}

export function TaskFilters({ filters, onChange }: TaskFiltersProps) {
  return (
    <div className="task-filters" role="region" aria-label="Filtros e ordenação de tarefas">
      <label className="task-filter-field">
        <span>Status</span>
        <select
          aria-label="Filtrar por status"
          value={filters.status}
          onChange={(event) =>
            onChange({ ...filters, status: event.target.value as TaskStatus | "all" })
          }
        >
          <option value="all">Todos</option>
          <option value="todo">Pendente</option>
          <option value="in_progress">Em andamento</option>
          <option value="done">Concluída</option>
        </select>
      </label>

      <label className="task-filter-field">
        <span>Prioridade</span>
        <select
          aria-label="Filtrar por prioridade"
          value={filters.priority}
          onChange={(event) =>
            onChange({ ...filters, priority: event.target.value as TaskPriority | "all" })
          }
        >
          <option value="all">Todas</option>
          <option value="high">Alta</option>
          <option value="medium">Média</option>
          <option value="low">Baixa</option>
        </select>
      </label>

      <label className="task-filter-field">
        <span>Ordenar por</span>
        <select
          aria-label="Ordenar tarefas"
          value={filters.sortBy}
          onChange={(event) =>
            onChange({ ...filters, sortBy: event.target.value as TaskSortField })
          }
        >
          <option value="default">Padrão (status e prazo)</option>
          <option value="due_date">Prazo</option>
          <option value="priority">Prioridade</option>
        </select>
      </label>
    </div>
  );
}
