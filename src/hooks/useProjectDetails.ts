import { useCallback, useEffect, useRef, useState } from "react";
import { noteService } from "../services/noteService";
import { projectService } from "../services/projectService";
import { taskService } from "../services/taskService";
import type { Note, ProjectSummary, Task, TaskInput, TaskStatus } from "../types/models";

export function useProjectDetails(projectId: string | null) {
  const [summary, setSummary] = useState<ProjectSummary | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const reload = useCallback(async () => {
    if (!projectId) {
      setSummary(null);
      setTasks([]);
      setNotes([]);
      setError(null);
      return;
    }
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const [nextSummary, nextTasks, nextNotes] = await Promise.all([
        projectService.getSummary(projectId),
        taskService.listByProject(projectId),
        noteService.inProject(projectId),
      ]);
      if (requestId === requestIdRef.current) {
        setSummary(nextSummary);
        setTasks(nextTasks);
        setNotes(nextNotes);
        setError(null);
      }
    } catch (reason) {
      if (requestId === requestIdRef.current) {
        setError(`Não foi possível carregar os detalhes do projeto: ${String(reason)}`);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const createTask = useCallback(async (input: TaskInput) => {
    if (!projectId) throw new Error("Nenhum projeto selecionado.");
    const created = await taskService.create(projectId, input);
    await reload();
    return created;
  }, [projectId, reload]);

  const updateTask = useCallback(async (taskId: string, input: TaskInput) => {
    const updated = await taskService.update(taskId, input);
    await reload();
    return updated;
  }, [reload]);

  const changeTaskStatus = useCallback(async (taskId: string, status: TaskStatus) => {
    const updated = await taskService.updateStatus(taskId, status);
    await reload();
    return updated;
  }, [reload]);

  const deleteTask = useCallback(async (taskId: string) => {
    await taskService.delete(taskId);
    await reload();
  }, [reload]);

  return {
    summary,
    tasks,
    notes,
    isLoading,
    error,
    reload,
    createTask,
    updateTask,
    changeTaskStatus,
    deleteTask,
  };
}
