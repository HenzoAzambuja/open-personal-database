import { useCallback, useEffect, useState } from "react";
import { templateService } from "../services/templateService";
import type { NoteTemplate, NoteTemplateInput } from "../types/models";

export function useTemplates() {
  const [templates, setTemplates] = useState<NoteTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      setTemplates(await templateService.list());
      setError(null);
    } catch (reason) {
      setError(`Não foi possível carregar os templates: ${String(reason)}`);
      throw reason;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void reload().catch(() => undefined); }, [reload]);

  const create = useCallback(async (input: NoteTemplateInput) => {
    const result = await templateService.create(input);
    setTemplates((current) => [...current, result].sort((a, b) => Number(b.is_builtin) - Number(a.is_builtin) || a.name.localeCompare(b.name)));
    return result;
  }, []);

  const update = useCallback(async (id: string, input: NoteTemplateInput) => {
    const result = await templateService.update(id, input);
    setTemplates((current) => current.map((template) => template.id === id ? result : template).sort((a, b) => Number(b.is_builtin) - Number(a.is_builtin) || a.name.localeCompare(b.name)));
    return result;
  }, []);

  const remove = useCallback(async (id: string) => {
    await templateService.delete(id);
    setTemplates((current) => current.filter((template) => template.id !== id));
  }, []);

  return { templates, isLoading, error, reload, create, update, remove };
}
