import { useCallback, useEffect, useMemo, useState } from "react";
import type { Collection } from "../components/layout/Sidebar";
import { noteService } from "../services/noteService";
import type { Note } from "../types/models";

interface UseCollectionOptions {
  notes: Note[];
  isLoading: boolean;
  isDirty: boolean;
  saveCurrent: () => Promise<void>;
  refreshDashboard: () => Promise<unknown>;
  closeSettings: () => void;
}

export function useCollection({
  notes,
  isLoading,
  isDirty,
  saveCurrent,
  refreshDashboard,
  closeSettings,
}: UseCollectionOptions) {
  const [collection, setCollection] = useState<Collection>({ type: "home" });
  const [collectionNotes, setCollectionNotes] = useState<Note[]>([]);
  const [collectionRevision, setCollectionRevision] = useState(0);
  const [collectionError, setCollectionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (collection.type === "project") {
      void noteService.inProject(collection.id).then((result) => {
        if (active) {
          setCollectionNotes(result);
          setCollectionError(null);
        }
      }).catch((reason: unknown) => {
        if (active) setCollectionError(`Falha ao carregar o projeto: ${String(reason)}`);
      });
    } else if (collection.type === "tag") {
      void noteService.withTag(collection.id).then((result) => {
        if (active) {
          setCollectionNotes(result);
          setCollectionError(null);
        }
      }).catch((reason: unknown) => {
        if (active) setCollectionError(`Falha ao carregar notas da tag: ${String(reason)}`);
      });
    } else {
      setCollectionNotes([]);
      setCollectionError(null);
    }
    return () => { active = false; };
  }, [collection, collectionRevision]);

  const visibleNotes = useMemo(() => {
    if (collection.type === "favorites") return notes.filter((note) => note.is_favorite);
    if (collection.type === "folder") return notes.filter((note) => note.folder_id === collection.id);
    if (collection.type === "project" || collection.type === "tag") {
      return collectionNotes.flatMap((item) => {
        const note = notes.find((candidate) => candidate.id === item.id);
        if (note) return [note];
        return isLoading ? [item] : [];
      });
    }
    return notes;
  }, [collection, collectionNotes, isLoading, notes]);

  const selectCollection = useCallback((next: Collection) => {
    closeSettings();
    if ((next.type === "home" || next.type === "dashboard" || next.type === "project") && isDirty) {
      void saveCurrent().catch(() => undefined);
    }
    if (next.type === "dashboard") {
      void refreshDashboard().catch(() => undefined);
    }
    setCollection(next);
  }, [closeSettings, refreshDashboard, isDirty, saveCurrent]);

  const bumpCollectionRevision = useCallback(() => {
    setCollectionRevision((revision) => revision + 1);
  }, []);

  return {
    collection,
    setCollection,
    collectionError,
    visibleNotes,
    selectCollection,
    bumpCollectionRevision,
  };
}
