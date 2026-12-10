import { invoke } from "@tauri-apps/api/core";
import type { DashboardData, Task, TaskInput, TaskStatus } from "../types/models";

export const taskService = {
  create: (projectId: string, input: TaskInput) =>
    invoke<Task>("create_task", {
      projectId,
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      dueDate: input.due_date,
    }),
  listAll: () => invoke<Task[]>("list_tasks"),
  listByProject: (projectId: string) =>
    invoke<Task[]>("list_project_tasks", { projectId }),
  get: (id: string) => invoke<Task>("get_task", { id }),
  update: (id: string, input: TaskInput) =>
    invoke<Task>("update_task", {
      id,
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      dueDate: input.due_date,
    }),
  updateStatus: (id: string, status: TaskStatus) =>
    invoke<Task>("update_task_status", { id, status }),
  delete: (id: string) => invoke<void>("delete_task", { id }),
  getDashboardData: () => invoke<DashboardData>("get_dashboard_data"),
};
