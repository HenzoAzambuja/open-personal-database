import { invoke } from "@tauri-apps/api/core";
import type { Tag } from "../types/models";

export const tagService = {
  list: () => invoke<Tag[]>("list_tags"),
  create: (name: string, color: string | null) =>
    invoke<Tag>("create_tag", { name, color }),
  rename: (id: string, name: string) => invoke<void>("rename_tag", { id, name }),
  delete: (id: string) => invoke<void>("delete_tag", { id }),
  addToNote: (noteId: string, tagId: string) =>
    invoke<void>("add_tag_to_note", { noteId, tagId }),
  removeFromNote: (noteId: string, tagId: string) =>
    invoke<void>("remove_tag_from_note", { noteId, tagId }),
};
