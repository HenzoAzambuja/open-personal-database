import type { Task, TaskStatus } from "../../types/models";
import { TaskCard } from "./TaskCard";

interface TaskListProps {
  tasks: Task[];
  emptyMessage: string;
  showProjectLink?: boolean;
  onOpenTask: (task: Task) => void;
  onOpenProject?: (projectId: string) => void;
  onStatusChange: (task: Task, status: TaskStatus) => void;
  onDelete: (task: Task) => void;
}

export function TaskList({
  tasks,
  emptyMessage,
  showProjectLink = false,
  onOpenTask,
  onOpenProject,
  onStatusChange,
  onDelete,
}: TaskListProps) {
  if (!tasks.length) {
    return <p className="panel-empty">{emptyMessage}</p>;
  }

  return (
    <div className="task-list">
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          showProjectLink={showProjectLink}
          onOpenTask={onOpenTask}
          onOpenProject={onOpenProject}
          onStatusChange={onStatusChange}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}
