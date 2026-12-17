import { useEffect, useState } from "react";
import type { Note } from "../types/models";

type NoteDraftPatch = Partial<Pick<Note, "title" | "content" | "folder_id">>;

export function useEditorDraft(
  note: Note | null,
  onChange: (patch: NoteDraftPatch) => void,
) {
  const [draftNote, setDraftNote] = useState<Note | null>(note);
  const currentNote = draftNote?.id === note?.id ? draftNote : note;

  useEffect(() => setDraftNote(note), [note]);

  const updateDraft = (patch: NoteDraftPatch): void => {
    if (!currentNote) return;
    setDraftNote((current) => current?.id === currentNote.id ? { ...current, ...patch } : current);
    onChange(patch);
  };

  return { note: currentNote, updateDraft };
}
