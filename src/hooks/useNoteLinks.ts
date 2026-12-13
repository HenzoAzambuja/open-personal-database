import { useEffect, useRef, useState } from "react";
import { noteService } from "../services/noteService";
import type { Note, NoteLinkResolution } from "../types/models";

interface NoteLinkActions {
  resolve: (sourceId: string, title: string, targetId: string) => Promise<void>;
  create: (sourceId: string, title: string) => Promise<void>;
}

export function useNoteLinks(
  note: Note | null,
  isDirty: boolean,
  actions: NoteLinkActions,
  onError: (message: string) => void,
) {
  const [linkResolutions, setLinkResolutions] = useState<NoteLinkResolution[]>([]);
  const [pendingNoteLinkTitle, setPendingNoteLinkTitle] = useState<string | null>(null);
  const [isResolvingNoteLink, setIsResolvingNoteLink] = useState(false);
  const [noteId, setNoteId] = useState<string | null>(null);
  const linkResolutionNoteIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!note) {
      linkResolutionNoteIdRef.current = null;
      setNoteId(null);
      setLinkResolutions([]);
      return;
    }
    if (isDirty) return;
    if (linkResolutionNoteIdRef.current !== note.id) {
      linkResolutionNoteIdRef.current = note.id;
      setLinkResolutions([]);
    }
    let active = true;
    const timeout = window.setTimeout(() => {
      void noteService.linkResolutions(note.id).then((result) => {
        if (active) {
          setNoteId(note.id);
          setLinkResolutions(result);
        }
      }).catch((reason: unknown) => {
        if (active) onError(`Falha ao carregar resoluções de links: ${String(reason)}`);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [isDirty, note?.id, onError]);

  const resolvePendingNoteLink = async (sourceId: string, targetId: string): Promise<boolean> => {
    if (!pendingNoteLinkTitle || isResolvingNoteLink) return false;
    setIsResolvingNoteLink(true);
    try {
      await actions.resolve(sourceId, pendingNoteLinkTitle, targetId);
      setPendingNoteLinkTitle(null);
      return true;
    } catch (reason) {
      onError(`Falha ao resolver link da nota: ${String(reason)}`);
      return false;
    } finally {
      setIsResolvingNoteLink(false);
    }
  };

  const createNoteFromPendingLink = async (sourceId: string): Promise<boolean> => {
    if (!pendingNoteLinkTitle || isResolvingNoteLink) return false;
    setIsResolvingNoteLink(true);
    try {
      await actions.create(sourceId, pendingNoteLinkTitle);
      setPendingNoteLinkTitle(null);
      return true;
    } catch (reason) {
      onError(`Falha ao criar nota pela referência: ${String(reason)}`);
      return false;
    } finally {
      setIsResolvingNoteLink(false);
    }
  };

  return {
    linkResolutions: noteId === note?.id ? linkResolutions : [],
    pendingNoteLinkTitle,
    setPendingNoteLinkTitle,
    isResolvingNoteLink,
    resolvePendingNoteLink,
    createNoteFromPendingLink,
  };
}
