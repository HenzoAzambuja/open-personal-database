import { invoke } from "@tauri-apps/api/core";
import type { StorageInfo } from "../types/preferences";

export const storageService = {
  getInfo: () => invoke<StorageInfo>("get_storage_info"),
};
