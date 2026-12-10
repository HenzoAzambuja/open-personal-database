import { invoke } from "@tauri-apps/api/core";
import type { Project, ProjectStatus, ProjectSummary } from "../types/models";

export const projectService = {
  list: () => invoke<Project[]>("list_projects"),
  listSummaries: () => invoke<ProjectSummary[]>("list_project_summaries"),
  getSummary: (id: string) => invoke<ProjectSummary>("get_project_summary", { id }),
  create: (name: string, description: string | null, status: ProjectStatus) =>
    invoke<Project>("create_project", { name, description, status }),
  update: (project: Project) =>
    invoke<void>("update_project", {
      id: project.id,
      name: project.name,
      description: project.description,
      status: project.status,
    }),
  delete: (id: string) => invoke<void>("delete_project", { id }),
  addNote: (projectId: string, noteId: string) =>
    invoke<void>("associate_note_to_project", { projectId, noteId }),
  removeNote: (projectId: string, noteId: string) =>
    invoke<void>("remove_note_from_project", { projectId, noteId }),
};
