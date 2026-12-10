import { useCallback, useEffect, useState } from "react";
import { tagService } from "../services/tagService";
import type { Tag } from "../types/models";

export function useTags() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => setTags(await tagService.list()), []);

  useEffect(() => {
    void reload().catch((reason: unknown) =>
      setError(`Não foi possível carregar tags: ${String(reason)}`),
    );
  }, [reload]);

  const create = useCallback(async (name: string) => {
    const tag = await tagService.create(name, null);
    setTags((current) => [...current, tag].sort((a, b) => a.name.localeCompare(b.name)));
  }, []);
  const rename = useCallback(async (id: string, name: string) => {
    await tagService.rename(id, name);
    setTags((current) => current.map((tag) => tag.id === id ? { ...tag, name } : tag));
  }, []);
  const remove = useCallback(async (id: string) => {
    await tagService.delete(id);
    setTags((current) => current.filter((tag) => tag.id !== id));
  }, []);
  const addToNote = useCallback((noteId: string, tagId: string) => tagService.addToNote(noteId, tagId), []);
  const removeFromNote = useCallback((noteId: string, tagId: string) => tagService.removeFromNote(noteId, tagId), []);

  return { tags, error, reload, create, rename, remove, addToNote, removeFromNote };
}
