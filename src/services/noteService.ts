import { invoke } from "@tauri-apps/api/core";
import type { Note } from "../types/models";

export const noteService = {
  list: () => invoke<Note[]>("list_notes"),
  get: (id: string) => invoke<Note>("get_note", { id }),
  backlinks: (id: string) => invoke<Note[]>("list_note_backlinks", { id }),
  recent: () => invoke<Note[]>("list_recent_notes"),
  create: (title: string, content: string, folderId: string | null) =>
    invoke<Note>("create_note", { title, content, folderId }),
  update: (note: Note) =>
    invoke<Note>("update_note", {
      id: note.id,
      title: note.title,
      content: note.content,
      folderId: note.folder_id,
    }),
  delete: (id: string) => invoke<void>("delete_note", { id }),
  favorites: () => invoke<Note[]>("list_favorite_notes"),
  search: (query: string) => invoke<Note[]>("search_notes", { query }),
  setFavorite: (id: string, favorite: boolean) =>
    invoke<void>("set_note_favorite", { id, favorite }),
  inProject: (projectId: string) =>
    invoke<Note[]>("list_project_notes", { projectId }),
  withTag: (tagId: string) => invoke<Note[]>("list_tag_notes", { tagId }),
  projectIds: (noteId: string) =>
    invoke<string[]>("list_note_project_ids", { noteId }),
  tagIds: (noteId: string) => invoke<string[]>("list_note_tag_ids", { noteId }),
};
