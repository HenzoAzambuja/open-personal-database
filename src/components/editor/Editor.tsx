import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import { FileText, X } from "lucide-react";
import { attachmentService } from "../../services/attachmentService";
import { noteService } from "../../services/noteService";
import { isSupportedImageMimeType } from "../../lib/attachments";
import {
  applyHeadingAtRange,
  continueTaskListAtCursor,
  createMarkdownTable,
  createTaskListMarkdown,
  createToggleMarkdown,
  getHeadingLevelAtCursor,
  insertMarkdownBlock,
  toggleTaskAtIndex,
  type HeadingLevel,
} from "../../lib/markdownEditor";
import { findNoteTitleMatches, insertNoteLinkAtRange } from "../../lib/noteLinks";
import { useNoteAttachments } from "../../hooks/useNoteAttachments";
import { useNoteLinks } from "../../hooks/useNoteLinks";
import type {
  Attachment,
  Folder,
  Note,
  NoteLinkTarget,
  Project,
  Tag,
} from "../../types/models";
import type { EditorPreferences, ResolvedTheme } from "../../types/preferences";
import { BacklinksPanel } from "../layout/BacklinksPanel";
import { EditorFooter } from "./EditorFooter";
import { EditorHeader, type EditorViewMode } from "./EditorHeader";
import { EditorToolbar } from "./EditorToolbar";
import { MarkdownPreview } from "./MarkdownPreview";
import { AttachmentPanel } from "./AttachmentPanel";
import { NoteLinkPickerDialog } from "./NoteLinkPickerDialog";
import { NoteRelations } from "./NoteRelations";

interface EditorProps {
  note: Note | null;
  notes: Note[];
  folders: Folder[];
  projects: Project[];
  tags: Tag[];
  preferences: EditorPreferences;
  globalTheme: ResolvedTheme;
  isDirty: boolean;
  isSaving: boolean;
  backlinks: Note[];
  backlinksLoading: boolean;
  backlinksError: string | null;
  onChange: (patch: Partial<Pick<Note, "title" | "content" | "folder_id">>) => void;
  onSave: () => void;
  onToggleFavorite: () => void;
  onDeleteNote: () => void;
  onSelectBacklink: (id: string) => void;
  onNavigateNote: (target: NoteLinkTarget) => void;
  onResolveNoteLink: (sourceId: string, title: string, targetId: string) => Promise<void>;
  onCreateNoteFromLink: (sourceId: string, title: string) => Promise<void>;
  onAddProject: (projectId: string, noteId: string) => Promise<void>;
  onRemoveProject: (projectId: string, noteId: string) => Promise<void>;
  onAddTag: (noteId: string, tagId: string) => Promise<void>;
  onRemoveTag: (noteId: string, tagId: string) => Promise<void>;
}

const AttachmentViewer = lazy(() => import("./AttachmentViewer").then((module) => ({ default: module.AttachmentViewer })));

export function Editor(props: EditorProps) {
  const [draftNote, setDraftNote] = useState<Note | null>(props.note);
  const note = draftNote?.id === props.note?.id ? draftNote : props.note;
  useEffect(() => setDraftNote(props.note), [props.note]);
  const updateDraft = (patch: Parameters<EditorProps["onChange"]>[0]): void => {
    if (!note) return;
    setDraftNote((current) => current?.id === note.id ? { ...current, ...patch } : current);
    props.onChange(patch);
  };
  const [mode, setMode] = useState<EditorViewMode>("edit");
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [isNotePickerOpen, setIsNotePickerOpen] = useState(false);
  const [selectedHeadingLevel, setSelectedHeadingLevel] = useState<HeadingLevel | null>(null);
  const [notePickerQuery, setNotePickerQuery] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const closeFullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const noteLinkSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const notePickerInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const currentNoteIdRef = useRef(note?.id);
  const currentContentRef = useRef(note?.content);
  const imageSelectionRef = useRef<{ noteId: string; content: string; start: number; end: number } | null>(null);
  currentNoteIdRef.current = note?.id;
  currentContentRef.current = note?.content;
  const noteAttachments = useNoteAttachments(note?.id ?? null, setEditorError);
  const {
    attachments,
    attachmentStatus,
    isUploading,
    isLoadingAttachments,
    viewerAttachment,
    setViewerAttachment,
    queueAttachment,
    uploadFiles,
    uploadDroppedPaths,
    openExternally: openAttachmentExternally,
    exportAttachment,
    removeAttachment,
  } = noteAttachments;
  const noteLinks = useNoteLinks(note, props.isDirty, {
    resolve: props.onResolveNoteLink,
    create: props.onCreateNoteFromLink,
  }, setEditorError);
  const {
    linkResolutions,
    pendingNoteLinkTitle,
    setPendingNoteLinkTitle,
    isResolvingNoteLink,
    resolvePendingNoteLink,
    createNoteFromPendingLink,
  } = noteLinks;
  const availableNotes = props.notes.filter((item) => item.id !== note?.id);
  const notePickerResults = availableNotes.filter((item) =>
    item.title.toLocaleLowerCase().includes(notePickerQuery.trim().toLocaleLowerCase()),
  );
  const pendingNoteLinkCandidates = pendingNoteLinkTitle
    ? findNoteTitleMatches(pendingNoteLinkTitle, props.notes)
    : [];
  const describeNoteLinkCandidate = (candidate: Note) => {
    const folderName = props.folders.find((folder) => folder.id === candidate.folder_id)?.name ?? "Sem pasta";
    const excerpt = candidate.content.replace(/\s+/g, " ").trim().slice(0, 96);
    return [folderName, candidate.updated_at, excerpt].filter(Boolean).join(" · ");
  };

  useEffect(() => {
    setMode(props.preferences.defaultViewMode);
    setSelectedHeadingLevel(note ? getHeadingLevelAtCursor(note.content, 0) : null);
    setEditorError(null);
    setViewerAttachment(null);
    if (props.preferences.focusBehavior === "title") {
      requestAnimationFrame(() => titleInputRef.current?.focus());
    } else if (props.preferences.focusBehavior === "content" && props.preferences.defaultViewMode !== "preview") {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [note?.id, props.preferences.defaultViewMode, props.preferences.focusBehavior]);

  useEffect(() => {
    if (!isPreviewFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setIsPreviewFullscreen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    closeFullscreenButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      requestAnimationFrame(() => fullscreenButtonRef.current?.focus());
    };
  }, [isPreviewFullscreen]);

  useEffect(() => {
    if (!note) {
      setProjectIds([]);
      setTagIds([]);
      return;
    }
    let active = true;
    void Promise.all([
      noteService.projectIds(note.id),
      noteService.tagIds(note.id),
    ]).then(([nextProjects, nextTags]) => {
      if (!active) return;
      setProjectIds(nextProjects);
      setTagIds(nextTags);
      setEditorError(null);
    }).catch((reason: unknown) => {
      if (active) setEditorError(`Não foi possível carregar relações: ${String(reason)}`);
    });
    return () => { active = false; };
  }, [note?.id]);

  const insertAtCursor = (prefix: string, suffix: string, placeholder: string) => {
    const textarea = textareaRef.current;
    if (!note) return;
    if (!textarea) {
      updateDraft({ content: `${note.content}${note.content ? "\n\n" : ""}${prefix}${placeholder}${suffix}` });
      setMode("edit");
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = note.content.slice(start, end) || placeholder;
    const content = note.content.slice(0, start) + prefix + selected + suffix + note.content.slice(end);
    updateDraft({ content });
    restoreEditorSelection(start + prefix.length + selected.length + suffix.length);
  };

  const restoreEditorSelection = (start: number, end = start) => {
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(start, end);
    });
  };

  const insertBlockAtCursor = (block: string) => {
    if (!note) return;
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? note.content.length;
    const end = textarea?.selectionEnd ?? note.content.length;
    const insertion = insertMarkdownBlock(note.content, start, end, block);
    updateDraft({ content: insertion.content });
    if (!textarea) setMode("edit");
    restoreEditorSelection(insertion.selectionStart, insertion.selectionEnd);
  };

  const insertToggle = () => {
    if (!note) return;
    const block = createToggleMarkdown();
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? note.content.length;
    const end = textarea?.selectionEnd ?? note.content.length;
    const insertion = insertMarkdownBlock(note.content, start, end, block);
    updateDraft({ content: insertion.content });
    if (!textarea) setMode("edit");
    const titleStart = insertion.selectionStart - block.length + ":::toggle ".length;
    restoreEditorSelection(titleStart, titleStart + "Título".length);
  };

  const applyHeading = (level: HeadingLevel) => {
    const textarea = textareaRef.current;
    if (!note || !textarea) return;
    const result = applyHeadingAtRange(note.content, textarea.selectionStart, textarea.selectionEnd, level);
    updateDraft({ content: result.content });
    setSelectedHeadingLevel(level);
    restoreEditorSelection(result.selectionStart, result.selectionEnd);
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || !note) return;
    const result = continueTaskListAtCursor(note.content, event.currentTarget.selectionStart);
    if (!result) return;
    event.preventDefault();
    updateDraft({ content: result.content });
    restoreEditorSelection(result.selectionStart, result.selectionEnd);
  };

  const handleTaskToggle = (taskIndex: number, checked: boolean) => {
    if (!note) return;
    const content = toggleTaskAtIndex(note.content, taskIndex, checked);
    if (content !== null && content !== note.content) updateDraft({ content });
  };

  const imageReference = (attachment: Attachment) => {
    const alt = attachment.filename.replace(/\\/g, "\\\\").replace(/[\[\]]/g, "\\$&");
    return `![${alt}](attachment:${attachment.id})`;
  };

  const insertAttachmentImage = (attachment: Attachment) => {
    const markdown = imageReference(attachment);
    if (textareaRef.current) {
      insertAtCursor("", "", markdown);
    } else if (note) {
      updateDraft({ content: `${note.content}${note.content ? "\n\n" : ""}${markdown}` });
      setMode("edit");
    }
  };

  const openImagePicker = () => {
    if (!note) return;
    const textarea = textareaRef.current;
    imageSelectionRef.current = {
      noteId: note.id,
      content: note.content,
      start: textarea?.selectionStart ?? note.content.length,
      end: textarea?.selectionEnd ?? note.content.length,
    };
    imageInputRef.current?.click();
  };

  const handleToolbarImageSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    const selection = imageSelectionRef.current;
    imageSelectionRef.current = null;
    if (!file || !selection) return;
    if (!isSupportedImageMimeType(file.type)) {
      setEditorError("Formato de imagem inválido. Use PNG, JPEG, GIF ou WebP.");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setEditorError("A imagem excede o limite de 50 MiB.");
      return;
    }

    queueAttachment(selection.noteId, {
      name: file.name,
      upload: () => attachmentService.add(selection.noteId, file),
      onUploaded: (attachment) => {
        if (currentNoteIdRef.current !== selection.noteId) return;
        const content = currentContentRef.current ?? "";
        const textarea = textareaRef.current;
        const range = content === selection.content
          ? { start: selection.start, end: selection.end }
          : { start: textarea?.selectionStart ?? content.length, end: textarea?.selectionEnd ?? content.length };
        const insertion = insertMarkdownBlock(content, range.start, range.end, imageReference(attachment));
        updateDraft({ content: insertion.content });
        restoreEditorSelection(insertion.selectionStart, insertion.selectionEnd);
      },
    });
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
      props.onNavigateNote(target);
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

  const addProject = async (projectId: string) => {
    if (!note || !projectId) return;
    try {
      await props.onAddProject(projectId, note.id);
      setProjectIds((current) => current.includes(projectId) ? current : [...current, projectId]);
    } catch (reason) {
      setEditorError(`Falha ao associar projeto: ${String(reason)}`);
    }
  };

  const addTag = async (tagId: string) => {
    if (!note || !tagId) return;
    try {
      await props.onAddTag(note.id, tagId);
      setTagIds((current) => current.includes(tagId) ? current : [...current, tagId]);
    } catch (reason) {
      setEditorError(`Falha ao associar tag: ${String(reason)}`);
    }
  };

  const removeProject = (projectId: string) => {
    if (!note) return;
    void props.onRemoveProject(projectId, note.id).then(() => setProjectIds((ids) => ids.filter((item) => item !== projectId))).catch((reason: unknown) => setEditorError(String(reason)));
  };

  const removeTag = (tagId: string) => {
    if (!note) return;
    void props.onRemoveTag(note.id, tagId).then(() => setTagIds((ids) => ids.filter((item) => item !== tagId))).catch((reason: unknown) => setEditorError(String(reason)));
  };

  if (!note) {
    return (
      <div className="empty-editor">
        <div className="empty-icon"><FileText size={28} /></div>
        <h1>Seu espaço de ideias</h1>
        <p>Crie uma nota ou selecione uma existente para começar.</p>
        <span>As notas são salvas localmente no banco SQLite.</span>
      </div>
    );
  }

  const editorTheme = props.preferences.theme === "auto" ? props.globalTheme : props.preferences.theme;
  const editorStyle = {
    "--editor-font-size": `${props.preferences.fontSize}px`,
    "--editor-line-height": props.preferences.lineHeight,
    "--reading-width": `${props.preferences.readingWidth}px`,
  } as CSSProperties;
  const markdownPreview = (
    <MarkdownPreview
      content={note.content}
      notes={props.notes}
      linkResolutions={linkResolutions}
      onNavigateNote={navigateFromPreview}
      onToggleTask={handleTaskToggle}
      onOpenAttachment={(id) => {
        const attachment = attachments.find((item) => item.id === id);
        if (attachment) setViewerAttachment(attachment);
        else setEditorError("O anexo referenciado não existe mais nesta nota.");
      }}
      onError={setEditorError}
    />
  );

  return (
    <section className="editor" data-editor-theme={editorTheme} style={editorStyle}>
      {editorError && <p className="editor-error" role="alert">{editorError}</p>}
      {attachmentStatus && <p className="attachment-success" role="status">{attachmentStatus}</p>}
      <EditorHeader
        title={note.title}
        folderId={note.folder_id}
        folders={props.folders}
        isFavorite={note.is_favorite}
        isDirty={props.isDirty}
        isSaving={props.isSaving}
        mode={mode}
        isPreviewFullscreen={isPreviewFullscreen}
        titleInputRef={titleInputRef}
        fullscreenButtonRef={fullscreenButtonRef}
        onTitleChange={(title) => updateDraft({ title })}
        onFolderChange={(folderId) => updateDraft({ folder_id: folderId })}
        onToggleFavorite={props.onToggleFavorite}
        onSave={props.onSave}
        onDeleteNote={props.onDeleteNote}
        onModeChange={setMode}
        onOpenFullscreen={() => setIsPreviewFullscreen(true)}
      />

      <NoteRelations
        projects={props.projects}
        tags={props.tags}
        projectIds={projectIds}
        tagIds={tagIds}
        onAddProject={addProject}
        onAddTag={addTag}
        onRemoveProject={removeProject}
        onRemoveTag={removeTag}
      />

      {mode !== "preview" && (
        <EditorToolbar
          onInsert={insertAtCursor}
          headingLevel={textareaRef.current
            ? getHeadingLevelAtCursor(note.content, textareaRef.current.selectionStart)
            : selectedHeadingLevel}
          onApplyHeading={applyHeading}
          onInsertTaskList={() => insertBlockAtCursor(createTaskListMarkdown())}
          onInsertToggle={insertToggle}
          onInsertTable={(rows, columns) => insertBlockAtCursor(createMarkdownTable(rows, columns))}
          onInsertDivider={() => insertBlockAtCursor("---")}
          onCreateNoteLink={openNotePicker}
          onChooseImage={openImagePicker}
          isUploadingImage={isUploading}
        />
      )}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={handleToolbarImageSelected}
        aria-label="Selecionar imagem para inserir no Markdown"
      />
      <div className={`editor-body mode-${mode}`}>
        {(mode === "edit" || mode === "split") && (
          <textarea
            ref={textareaRef}
            className="markdown-input"
            value={note.content}
            wrap={props.preferences.wordWrap ? "soft" : "off"}
            onChange={(event) => updateDraft({ content: event.target.value })}
            onKeyDown={handleEditorKeyDown}
            onSelect={(event) => setSelectedHeadingLevel(getHeadingLevelAtCursor(event.currentTarget.value, event.currentTarget.selectionStart))}
            placeholder={"# Comece a escrever\n\nUse Markdown para organizar suas ideias..."}
            spellCheck
            aria-label="Conteúdo Markdown"
          />
        )}
        {(mode === "preview" || mode === "split") && !isPreviewFullscreen && (
          <div className="preview-pane">{markdownPreview}</div>
        )}
      </div>
      <AttachmentPanel
        attachments={attachments}
        isLoading={isLoadingAttachments}
        isUploading={isUploading}
        onUpload={uploadFiles}
        onUploadPaths={uploadDroppedPaths}
        onUploadError={setEditorError}
        onView={setViewerAttachment}
        onInsertImage={insertAttachmentImage}
        onOpenExternal={(attachment) => void openAttachmentExternally(attachment)}
        onExport={(attachment) => void exportAttachment(attachment)}
        onRemove={(attachment) => void removeAttachment(attachment)}
      />
      <BacklinksPanel
        notes={props.backlinks}
        isLoading={props.backlinksLoading}
        error={props.backlinksError}
        onSelectNote={props.onSelectBacklink}
      />
      <EditorFooter
        content={note.content}
        showStatistics={props.preferences.showStatistics}
        isSaving={props.isSaving}
        isDirty={props.isDirty}
      />
      {isNotePickerOpen && (
        <NoteLinkPickerDialog
          pendingNoteLinkTitle={pendingNoteLinkTitle}
          isResolvingNoteLink={isResolvingNoteLink}
          candidates={pendingNoteLinkCandidates}
          availableNotes={availableNotes}
          searchResults={notePickerResults}
          query={notePickerQuery}
          describeCandidate={describeNoteLinkCandidate}
          searchInputRef={notePickerInputRef}
          onQueryChange={setNotePickerQuery}
          onClose={closeNotePicker}
          onSelectCandidate={selectPendingNoteLink}
          onCreateNote={createNoteFromPendingLinkAction}
          onInsertLink={insertNoteLink}
        />
      )}
      {viewerAttachment && <Suspense fallback={<div className="attachment-viewer-backdrop"><p className="attachment-viewer-message">Carregando visualizador...</p></div>}><AttachmentViewer
        attachments={attachments.filter((attachment) => attachment.mime_type !== "image/svg+xml")}
        selected={viewerAttachment}
        onSelect={setViewerAttachment}
        onClose={() => setViewerAttachment(null)}
      /></Suspense>}
      {isPreviewFullscreen && createPortal(
        <div
          className="editor-preview-fullscreen"
          data-editor-theme={editorTheme}
          style={editorStyle}
          role="dialog"
          aria-modal="true"
          aria-label="Preview em tela cheia"
          tabIndex={-1}
        >
          <button
            ref={closeFullscreenButtonRef}
            type="button"
            className="icon-button editor-preview-fullscreen-close"
            aria-label="Fechar Preview em tela cheia"
            title="Fechar Preview"
            onClick={() => setIsPreviewFullscreen(false)}
          ><X size={18} /></button>
          <div className="editor-preview-fullscreen-scroll">{markdownPreview}</div>
        </div>,
        document.body,
      )}
    </section>
  );
}
