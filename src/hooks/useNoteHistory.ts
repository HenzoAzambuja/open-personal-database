import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Collection } from "../components/layout/Sidebar";
import {
  appendNoteNavigation,
  emptyNoteHistory,
  moveNoteHistory,
  type NoteHistory,
} from "../lib/noteHistory";

interface UseNoteHistoryOptions {
  selectNote: (id: string) => Promise<void>;
  run: (action: () => Promise<unknown>) => Promise<void>;
  setCollection: Dispatch<SetStateAction<Collection>>;
}

export function useNoteHistory({ selectNote, run, setCollection }: UseNoteHistoryOptions) {
  const [noteHistory, setNoteHistory] = useState<NoteHistory>(emptyNoteHistory);
  const noteHistoryRef = useRef(noteHistory);
  const navigationQueueRef = useRef<Promise<void>>(Promise.resolve());

  const updateNoteHistory = useCallback((next: NoteHistory) => {
    noteHistoryRef.current = next;
    setNoteHistory(next);
  }, []);

  const recordNoteNavigation = useCallback((id: string) => {
    updateNoteHistory(appendNoteNavigation(noteHistoryRef.current, id));
  }, [updateNoteHistory]);

  const navigateToNoteById = useCallback((id: string, historyIndex?: number) => {
    const operation = navigationQueueRef.current.then(async () => {
      await selectNote(id);
      if (historyIndex === undefined) {
        recordNoteNavigation(id);
      } else {
        updateNoteHistory({ ...noteHistoryRef.current, index: historyIndex });
      }
      setCollection({ type: "all" });
    });
    navigationQueueRef.current = operation.catch(() => undefined);
    return operation;
  }, [recordNoteNavigation, selectNote, setCollection, updateNoteHistory]);

  const moveInNoteHistory = useCallback((offset: -1 | 1) => {
    const destination = moveNoteHistory(noteHistoryRef.current, offset);
    if (!destination) return;
    void run(async () => {
      await navigateToNoteById(destination.id, destination.index);
    });
  }, [navigateToNoteById, run]);

  return {
    noteHistory,
    noteHistoryRef,
    updateNoteHistory,
    recordNoteNavigation,
    navigateToNoteById,
    moveInNoteHistory,
  };
}
