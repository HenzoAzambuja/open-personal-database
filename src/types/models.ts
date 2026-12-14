export interface Note {
  id: string;
  folder_id: string | null;
  title: string;
  content: string;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
}

export interface NoteSearchResult {
  id: string;
  title: string;
  folder_id: string | null;
  is_favorite: boolean;
  updated_at: string;
  snippet: string;
}

export interface NoteTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  content: string;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export type NoteTemplateInput = Pick<NoteTemplate, "name" | "description" | "category" | "icon" | "content">;

export type { NoteLinkResolution, NoteLinkTarget } from "../lib/noteLinks";

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  created_at: string;
}

export type ProjectStatus = "active" | "paused" | "completed" | "archived";

export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
}

export interface ProjectSummary extends Project {
  total_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  progress_percent: number;
}

export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface Task {
  id: string;
  project_id: string;
  project_name: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface TaskInput {
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
}

export interface DashboardStats {
  total_projects: number;
  active_projects: number;
  completed_projects: number;
  todo_tasks: number;
  in_progress_tasks: number;
  done_tasks: number;
  overdue_tasks: number;
}

export interface RecentActivity {
  kind: "project_updated" | "task_created" | "task_completed";
  entity_id: string;
  title: string;
  project_id: string;
  project_name: string;
  timestamp: string;
}

export interface DashboardData {
  stats: DashboardStats;
  active_projects: ProjectSummary[];
  todo_tasks: Task[];
  in_progress_tasks: Task[];
  overdue_tasks: Task[];
  recent_done_tasks: Task[];
  recent_activities: RecentActivity[];
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
}

export interface Attachment {
  id: string;
  note_id: string;
  filename: string;
  file_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface AttachmentData {
  attachment: Attachment;
  bytes: Uint8Array;
}

export interface BackupInfo {
  format_version: number;
  created_at: string;
  application_version: string;
  database_schema_version: number;
  attachment_count: number;
  archive_size_bytes: number;
}

export interface BackupOperationResult {
  completed_at: string;
  attachment_count: number;
  backup_path: string;
  safety_backup_path: string | null;
}

export interface SearchFilters {
  folderId: string | null;
  favoriteOnly: boolean;
  tagId: string | null;
  updatedAfter: string | null;
  updatedBefore: string | null;
  projectStatus: ProjectStatus | null;
  projectId: string | null;
  taskStatus: TaskStatus | null;
  taskPriority: TaskPriority | null;
  dueAfter: string | null;
  dueBefore: string | null;
  overdueOnly: boolean;
}

export interface SearchResult {
  entityType: "note" | "folder" | "project" | "task" | "tag";
  entityId: string;
  title: string;
  snippet: string;
  folderId: string | null;
  folderName: string | null;
  updatedAt: string | null;
  isFavorite: boolean | null;
  description: string | null;
  status: string | null;
  projectId: string | null;
  projectName: string | null;
  priority: string | null;
  dueDate: string | null;
  isOverdue: boolean | null;
  color: string | null;
  rank: number;
}

export interface SearchPage {
  items: SearchResult[];
  total: number;
  limit: number;
  offset: number;
}
