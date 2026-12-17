import { useRef, useState, type RefObject } from "react";
import { findNoteTitleMatches, insertNoteLinkAtRange, type NoteLinkTarget } from "../lib/noteLinks";
import type { Folder, Note } from "../types/models";

type NoteDraftPatch = Partial<Pick<Note, "title" | "content" | "folder_id">>;

interface UseNoteLinkPickerOptions {
  note: Note | null;
  notes: Note[];
  folders: Folder[];
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  pendingNoteLinkTitle: string | null;
  setPendingNoteLinkTitle: (title: string | null) => void;
  resolvePendingNoteLink: (sourceId: string, targetId: string) => Promise<boolean>;
  createNoteFromPendingLink: (sourceId: string) => Promise<boolean>;
  updateDraft: (patch: NoteDraftPatch) => void;
  onNavigateNote: (target: NoteLinkTarget) => void;
}

export function useNoteLinkPicker({
  note,
  notes,
  folders,
  textareaRef,
  pendingNoteLinkTitle,
  setPendingNoteLinkTitle,
  resolvePendingNoteLink,
  createNoteFromPendingLink,
  updateDraft,
  onNavigateNote,
}: UseNoteLinkPickerOptions) {
  const [isNotePickerOpen, setIsNotePickerOpen] = useState(false);
  const [notePickerQuery, setNotePickerQuery] = useState("");
  const noteLinkSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const notePickerInputRef = useRef<HTMLInputElement>(null);

  const availableNotes = notes.filter((item) => item.id !== note?.id);
  const notePickerResults = availableNotes.filter((item) =>
    item.title.toLocaleLowerCase().includes(notePickerQuery.trim().toLocaleLowerCase()),
  );
  const pendingNoteLinkCandidates = pendingNoteLinkTitle
    ? findNoteTitleMatches(pendingNoteLinkTitle, notes)
    : [];
  const describeNoteLinkCandidate = (candidate: Note) => {
    const folderName = folders.find((folder) => folder.id === candidate.folder_id)?.name ?? "Sem pasta";
    const excerpt = candidate.content.replace(/\s+/g, " ").trim().slice(0, 96);
    return [folderName, candidate.updated_at, excerpt].filter(Boolean).join(" · ");
  };

  const openNotePicker = () => {
    const textarea = textareaRef.current;
    noteLinkSelectionRef.current = textarea
      ? { start: textarea.selectionStart, end: textarea.selectionEnd }
      : { start: note?.content.length ?? 0, end: note?.content.length ?? 0 };
    setNotePickerQuery("");
    setIsNotePickerOpen(true);
    requestAnimationFrame(() => notePickerInputRef.current?.focus());
  };

  const closeNotePicker = () => {
    setIsNotePickerOpen(false);
    setPendingNoteLinkTitle(null);
  };

  const insertNoteLink = (target: Note) => {
    if (!note) return;
    const selection = noteLinkSelectionRef.current ?? {
      start: note.content.length,
      end: note.content.length,
    };
    const start = Math.min(selection.start, note.content.length);
    const end = Math.min(Math.max(selection.end, start), note.content.length);
    const insertion = insertNoteLinkAtRange(note.content, target.id, start, end);
    updateDraft({ content: insertion.content });
    setIsNotePickerOpen(false);
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(insertion.cursor, insertion.cursor);
    });
  };

  const navigateFromPreview = (target: NoteLinkTarget) => {
    if (target.type === "id") {
      onNavigateNote(target);
      return;
    }
    setPendingNoteLinkTitle(target.value);
    setNotePickerQuery("");
    setIsNotePickerOpen(true);
  };

  const selectPendingNoteLink = async (targetId: string) => {
    if (note && await resolvePendingNoteLink(note.id, targetId)) setIsNotePickerOpen(false);
  };

  const createNoteFromPendingLinkAction = async () => {
    if (note && await createNoteFromPendingLink(note.id)) setIsNotePickerOpen(false);
  };

  return {
    isNotePickerOpen,
    notePickerQuery,
    setNotePickerQuery,
    availableNotes,
    notePickerResults,
    pendingNoteLinkCandidates,
    describeNoteLinkCandidate,
    notePickerInputRef,
    openNotePicker,
    closeNotePicker,
    insertNoteLink,
    navigateFromPreview,
    selectPendingNoteLink,
    createNoteFromPendingLinkAction,
  };
}
