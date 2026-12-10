import { useCallback, useEffect, useState } from "react";
import { folderService } from "../services/folderService";
import type { Folder } from "../types/models";

export function useFolders() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const result = await folderService.list();
    setFolders(result);
  }, []);

  useEffect(() => {
    void reload().catch((reason: unknown) =>
      setError(`Não foi possível carregar as pastas: ${String(reason)}`),
    );
  }, [reload]);

  const create = useCallback(async (name: string, parentId: string | null) => {
    const folder = await folderService.create(name, parentId);
    setFolders((current) => [...current, folder].sort((a, b) => a.name.localeCompare(b.name)));
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    await folderService.rename(id, name);
    setFolders((current) => current.map((folder) => folder.id === id ? { ...folder, name } : folder));
  }, []);

  const remove = useCallback(async (id: string) => {
    await folderService.delete(id);
    setFolders((current) => current
      .filter((folder) => folder.id !== id)
      .map((folder) => folder.parent_id === id ? { ...folder, parent_id: null } : folder));
  }, []);

  return { folders, error, reload, create, rename, remove };
}
