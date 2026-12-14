import { invoke } from "@tauri-apps/api/core";
import type { BackupInfo, BackupOperationResult } from "../types/models";

export interface ManagedBackup {
  fileName: string;
  sizeBytes: number;
  createdAt: string | null;
}

export interface BackupDeletionFailure {
  fileName: string;
  error: string;
}

export interface BackupDeletionResult {
  deletedCount: number;
  failures: BackupDeletionFailure[];
}

export const backupService = {
  create: (outputPath: string) =>
    invoke<BackupOperationResult>("create_backup", { outputPath }),
  inspect: (inputPath: string) =>
    invoke<BackupInfo>("inspect_backup", { inputPath }),
  restore: (inputPath: string) =>
    invoke<BackupOperationResult>("restore_backup", { inputPath }),
  listManaged: () => invoke<ManagedBackup[]>("list_managed_backups"),
  deleteManaged: (fileName: string) =>
    invoke<void>("delete_managed_backup", { fileName }),
  deleteAllManaged: () =>
    invoke<BackupDeletionResult>("delete_all_managed_backups"),
};
