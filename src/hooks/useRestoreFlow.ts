import { useCallback } from "react";

interface UseRestoreFlowOptions {
  resetNotesAfterRestore: () => Promise<void>;
  reloadFolders: () => Promise<void>;
  reloadProjects: () => Promise<void>;
  reloadTags: () => Promise<void>;
  reloadTemplates: () => Promise<void>;
  refreshRecentNotes: () => Promise<unknown>;
  refreshDashboard: () => Promise<unknown>;
  onRestored: () => void;
}

export function useRestoreFlow({
  resetNotesAfterRestore,
  reloadFolders,
  reloadProjects,
  reloadTags,
  reloadTemplates,
  refreshRecentNotes,
  refreshDashboard,
  onRestored,
}: UseRestoreFlowOptions) {
  const restoreCompleted = useCallback(async () => {
    await Promise.all([
      resetNotesAfterRestore(),
      reloadFolders(),
      reloadProjects(),
      reloadTags(),
      reloadTemplates(),
    ]);
    await Promise.all([
      refreshRecentNotes(),
      refreshDashboard(),
    ]);
    onRestored();
  }, [
    refreshDashboard,
    reloadFolders,
    resetNotesAfterRestore,
    reloadProjects,
    refreshRecentNotes,
    reloadTags,
    reloadTemplates,
    onRestored,
  ]);

  return { restoreCompleted };
}
