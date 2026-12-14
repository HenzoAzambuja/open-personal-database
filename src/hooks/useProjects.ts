import { useCallback, useEffect, useState } from "react";
import { projectService } from "../services/projectService";
import type { Project, ProjectStatus } from "../types/models";

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await projectService.list();
      setProjects(result);
      setError(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload().catch((reason: unknown) =>
      setError(`Não foi possível carregar projetos: ${String(reason)}`),
    );
  }, [reload]);

  const create = useCallback(async (name: string) => {
    const project = await projectService.create(name, null, "active");
    setProjects((current) => [project, ...current]);
  }, []);
  const update = useCallback(async (project: Project) => {
    await projectService.update(project);
    setProjects((current) => current.map((item) => item.id === project.id ? project : item));
  }, []);
  const remove = useCallback(async (id: string) => {
    await projectService.delete(id);
    setProjects((current) => current.filter((project) => project.id !== id));
  }, []);
  const setStatus = useCallback(async (project: Project, status: ProjectStatus) => {
    await update({ ...project, status });
  }, [update]);
  const addNote = useCallback((projectId: string, noteId: string) =>
    projectService.addNote(projectId, noteId), []);
  const removeNote = useCallback((projectId: string, noteId: string) =>
    projectService.removeNote(projectId, noteId), []);

  return { projects, isLoading, error, reload, create, update, remove, setStatus, addNote, removeNote };
}
