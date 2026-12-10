import { invoke } from "@tauri-apps/api/core";
import type { Folder } from "../types/models";

export const folderService = {
  list: () => invoke<Folder[]>("list_folders"),
  create: (name: string, parentId: string | null) =>
    invoke<Folder>("create_folder", { name, parentId }),
  rename: (id: string, name: string) => invoke<void>("rename_folder", { id, name }),
  delete: (id: string) => invoke<void>("delete_folder", { id }),
};
