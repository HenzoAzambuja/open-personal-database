export interface Note {
  id: string;
  folder_id: string | null;
  title: string;
  content: string;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
}

export type { NoteLinkTarget } from "../lib/noteLinks";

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
  bytes: number[];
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
