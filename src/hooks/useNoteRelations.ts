import { useEffect, useState } from "react";
import { noteService } from "../services/noteService";

interface UseNoteRelationsOptions {
  noteId: string | undefined;
  onAddProject: (projectId: string, noteId: string) => Promise<void>;
  onRemoveProject: (projectId: string, noteId: string) => Promise<void>;
  onAddTag: (noteId: string, tagId: string) => Promise<void>;
  onRemoveTag: (noteId: string, tagId: string) => Promise<void>;
  onError: (message: string | null) => void;
}

export function useNoteRelations({
  noteId,
  onAddProject,
  onRemoveProject,
  onAddTag,
  onRemoveTag,
  onError,
}: UseNoteRelationsOptions) {
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);

  useEffect(() => {
    if (!noteId) {
      setProjectIds([]);
      setTagIds([]);
      return;
    }
    let active = true;
    void Promise.all([
      noteService.projectIds(noteId),
      noteService.tagIds(noteId),
    ]).then(([nextProjects, nextTags]) => {
      if (!active) return;
      setProjectIds(nextProjects);
      setTagIds(nextTags);
      onError(null);
    }).catch((reason: unknown) => {
      if (active) onError(`Não foi possível carregar relações: ${String(reason)}`);
    });
    return () => { active = false; };
  }, [noteId, onError]);

  const addProject = async (projectId: string) => {
    if (!noteId || !projectId) return;
    try {
      await onAddProject(projectId, noteId);
      setProjectIds((current) => current.includes(projectId) ? current : [...current, projectId]);
    } catch (reason) {
      onError(`Falha ao associar projeto: ${String(reason)}`);
    }
  };

  const addTag = async (tagId: string) => {
    if (!noteId || !tagId) return;
    try {
      await onAddTag(noteId, tagId);
      setTagIds((current) => current.includes(tagId) ? current : [...current, tagId]);
    } catch (reason) {
      onError(`Falha ao associar tag: ${String(reason)}`);
    }
  };

  const removeProject = (projectId: string) => {
    if (!noteId) return;
    void onRemoveProject(projectId, noteId).then(() => setProjectIds((ids) => ids.filter((item) => item !== projectId))).catch((reason: unknown) => onError(String(reason)));
  };

  const removeTag = (tagId: string) => {
    if (!noteId) return;
    void onRemoveTag(noteId, tagId).then(() => setTagIds((ids) => ids.filter((item) => item !== tagId))).catch((reason: unknown) => onError(String(reason)));
  };

  return { projectIds, tagIds, addProject, addTag, removeProject, removeTag };
}
