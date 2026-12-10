import { invoke } from "@tauri-apps/api/core";
import type { BackupInfo, BackupOperationResult } from "../types/models";

export const backupService = {
  create: (outputPath: string) =>
    invoke<BackupOperationResult>("create_backup", { outputPath }),
  inspect: (inputPath: string) =>
    invoke<BackupInfo>("inspect_backup", { inputPath }),
  restore: (inputPath: string) =>
    invoke<BackupOperationResult>("restore_backup", { inputPath }),
};
