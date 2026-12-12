import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import {
  Expand, Eye, FilePlus2, FileText, Heart, PencilLine, Save, Trash2, X,
} from "lucide-react";
import { openPath } from "@tauri-apps/plugin-opener";
import { save as chooseSavePath } from "@tauri-apps/plugin-dialog";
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
import type {
  Attachment,
  Folder,
  Note,
  NoteLinkResolution,
  NoteLinkTarget,
  Project,
  Tag,
} from "../../types/models";
import type { EditorPreferences, ResolvedTheme } from "../../types/preferences";
import { BacklinksPanel } from "../layout/BacklinksPanel";
import { EditorStats } from "./EditorStats";
import { EditorToolbar } from "./EditorToolbar";
import { MarkdownPreview } from "./MarkdownPreview";
import { AttachmentPanel } from "./AttachmentPanel";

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

type ViewMode = "edit" | "preview" | "split";
const AttachmentViewer = lazy(() => import("./AttachmentViewer").then((module) => ({ default: module.AttachmentViewer })));

export function Editor(props: EditorProps) {
  const { note } = props;
  const [mode, setMode] = useState<ViewMode>("edit");
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [attachmentStatus, setAttachmentStatus] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingAttachments, setIsLoadingAttachments] = useState(false);
  const [viewerAttachment, setViewerAttachment] = useState<Attachment | null>(null);
  const [isNotePickerOpen, setIsNotePickerOpen] = useState(false);
  const [selectedHeadingLevel, setSelectedHeadingLevel] = useState<HeadingLevel | null>(null);
  const [pendingNoteLinkTitle, setPendingNoteLinkTitle] = useState<string | null>(null);
  const [linkResolutions, setLinkResolutions] = useState<NoteLinkResolution[]>([]);
  const [isResolvingNoteLink, setIsResolvingNoteLink] = useState(false);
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
  const linkResolutionNoteIdRef = useRef<string | null>(null);
  const attachmentUploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  currentNoteIdRef.current = note?.id;
  currentContentRef.current = note?.content;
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
    setAttachmentStatus(null);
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
      linkResolutionNoteIdRef.current = null;
      setLinkResolutions([]);
      return;
    }
    if (linkResolutionNoteIdRef.current !== note.id) {
      linkResolutionNoteIdRef.current = note.id;
      setLinkResolutions([]);
    }
    let active = true;
    const timeout = window.setTimeout(() => {
      void noteService.linkResolutions(note.id).then((result) => {
        if (active) setLinkResolutions(result);
      }).catch((reason: unknown) => {
        if (active) setEditorError("Falha ao carregar resoluções de links: " + String(reason));
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [note?.id, note?.content]);

  useEffect(() => {
    if (!note) {
      setAttachments([]);
      setProjectIds([]);
      setTagIds([]);
      return;
    }
    let active = true;
    setIsLoadingAttachments(true);
    setAttachments([]);
    void Promise.all([
      attachmentService.list(note.id),
      noteService.projectIds(note.id),
      noteService.tagIds(note.id),
    ]).then(([nextAttachments, nextProjects, nextTags]) => {
      if (!active) return;
      setAttachments(nextAttachments);
      setProjectIds(nextProjects);
      setTagIds(nextTags);
      setEditorError(null);
    }).catch((reason: unknown) => {
      if (active) setEditorError(`Não foi possível carregar anexos ou relações: ${String(reason)}`);
    }).finally(() => {
      if (active) setIsLoadingAttachments(false);
    });
    return () => { active = false; };
  }, [note?.id]);

  const insertAtCursor = (prefix: string, suffix: string, placeholder: string) => {
    const textarea = textareaRef.current;
    if (!note) return;
    if (!textarea) {
      props.onChange({ content: `${note.content}${note.content ? "\n\n" : ""}${prefix}${placeholder}${suffix}` });
      setMode("edit");
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = note.content.slice(start, end) || placeholder;
    const content = note.content.slice(0, start) + prefix + selected + suffix + note.content.slice(end);
    props.onChange({ content });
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
    props.onChange({ content: insertion.content });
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
    props.onChange({ content: insertion.content });
    if (!textarea) setMode("edit");
    const titleStart = insertion.selectionStart - block.length + ":::toggle ".length;
    restoreEditorSelection(titleStart, titleStart + "Título".length);
  };

  const applyHeading = (level: HeadingLevel) => {
    const textarea = textareaRef.current;
    if (!note || !textarea) return;
    const result = applyHeadingAtRange(note.content, textarea.selectionStart, textarea.selectionEnd, level);
    props.onChange({ content: result.content });
    setSelectedHeadingLevel(level);
    restoreEditorSelection(result.selectionStart, result.selectionEnd);
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || !note) return;
    const result = continueTaskListAtCursor(note.content, event.currentTarget.selectionStart);
    if (!result) return;
    event.preventDefault();
    props.onChange({ content: result.content });
    restoreEditorSelection(result.selectionStart, result.selectionEnd);
  };

  const handleTaskToggle = (taskIndex: number, checked: boolean) => {
    if (!note) return;
    const content = toggleTaskAtIndex(note.content, taskIndex, checked);
    if (content !== null && content !== note.content) props.onChange({ content });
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
      props.onChange({ content: `${note.content}${note.content ? "\n\n" : ""}${markdown}` });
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

    queueAttachmentUploads(selection.noteId, [{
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
        props.onChange({ content: insertion.content });
        restoreEditorSelection(insertion.selectionStart, insertion.selectionEnd);
      },
    }]);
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
    props.onChange({ content: insertion.content });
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
    if (!note || !pendingNoteLinkTitle || isResolvingNoteLink) return;
    setIsResolvingNoteLink(true);
    try {
      await props.onResolveNoteLink(note.id, pendingNoteLinkTitle, targetId);
      setIsNotePickerOpen(false);
      setPendingNoteLinkTitle(null);
    } catch (reason) {
      setEditorError("Falha ao resolver link da nota: " + String(reason));
    } finally {
      setIsResolvingNoteLink(false);
    }
  };

  const createNoteFromPendingLink = async () => {
    if (!note || !pendingNoteLinkTitle || isResolvingNoteLink) return;
    setIsResolvingNoteLink(true);
    try {
      await props.onCreateNoteFromLink(note.id, pendingNoteLinkTitle);
      setIsNotePickerOpen(false);
      setPendingNoteLinkTitle(null);
    } catch (reason) {
      setEditorError("Falha ao criar nota pela referência: " + String(reason));
    } finally {
      setIsResolvingNoteLink(false);
    }
  };

  const refreshAttachments = async (noteId: string) => {
    const nextAttachments = await attachmentService.list(noteId);
    if (currentNoteIdRef.current === noteId) setAttachments(nextAttachments);
  };

  const queueAttachmentUploads = (noteId: string, items: Array<{
    name: string;
    upload: () => Promise<Attachment>;
    onUploaded?: (attachment: Attachment) => void;
  }>) => {
    const processBatch = async () => {
      setIsUploading(true);
      setEditorError(null);
      setAttachmentStatus(null);
      const failures: string[] = [];
      let uploaded = 0;
      for (const item of items) {
        try {
          const attachment = await item.upload();
          item.onUploaded?.(attachment);
          uploaded += 1;
        } catch (reason) {
          failures.push(`${item.name}: ${String(reason)}`);
        }
      }
      try {
        await refreshAttachments(noteId);
      } catch (reason) {
        failures.push(`Falha ao atualizar a lista: ${String(reason)}`);
      }
      if (currentNoteIdRef.current === noteId) {
        if (uploaded) setAttachmentStatus(`${uploaded} arquivo(s) adicionado(s).`);
        if (failures.length) setEditorError(`Falha em ${failures.length} item(ns): ${failures.join("; ")}`);
      }
      setIsUploading(false);
    };
    const queuedBatch = attachmentUploadQueueRef.current.then(processBatch, processBatch);
    attachmentUploadQueueRef.current = queuedBatch.catch((reason: unknown) => {
      if (currentNoteIdRef.current === noteId) setEditorError(`Falha inesperada no upload: ${String(reason)}`);
    });
  };

  const uploadFiles = (files: FileList | File[] | null) => {
    if (!note || !files?.length) return;
    const noteId = note.id;
    const items = Array.from(files, (file) => ({
      name: file.name,
      upload: () => {
        if (file.size > 50 * 1024 * 1024) return Promise.reject(new Error("Excede o limite de 50 MiB."));
        return attachmentService.add(noteId, file);
      },
    }));
    queueAttachmentUploads(noteId, items);
  };

  const uploadDroppedPaths = (paths: string[]) => {
    if (!note || !paths.length) return;
    const noteId = note.id;
    const items = paths.map((path) => ({
      name: path.split(/[\\/]/).pop() || path,
      upload: () => attachmentService.addDroppedPath(noteId, path),
    }));
    queueAttachmentUploads(noteId, items);
  };

  const openAttachmentExternally = async (attachment: Attachment) => {
    try {
      await openPath(await attachmentService.managedPath(attachment.id));
    } catch (reason) {
      setEditorError(`Falha ao abrir anexo externamente: ${String(reason)}`);
    }
  };

  const exportAttachment = async (attachment: Attachment) => {
    try {
      const destination = await chooseSavePath({ defaultPath: attachment.filename, title: "Salvar cópia do anexo" });
      if (!destination) return;
      await attachmentService.export(attachment.id, destination);
    } catch (reason) {
      setEditorError(`Falha ao exportar anexo: ${String(reason)}`);
    }
  };

  const removeAttachment = async (attachment: Attachment) => {
    if (!note || !window.confirm(`Remover o anexo "${attachment.filename}"?`)) return;
    const noteId = note.id;
    try {
      await attachmentService.delete(attachment.id);
      await refreshAttachments(noteId);
    } catch (reason) {
      setEditorError(`Falha ao remover anexo: ${String(reason)}`);
    }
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
      linkResolutions={
        linkResolutionNoteIdRef.current === note.id ? linkResolutions : []
      }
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
      <div className="editor-header">
        <div className="editor-title-area">
          <input
            ref={titleInputRef}
            className="note-title-input"
            value={note.title}
            onChange={(event) => props.onChange({ title: event.target.value })}
            aria-label="Título da nota"
            placeholder="Sem título"
          />
          <div className="note-meta">
            <select
              aria-label="Pasta da nota"
              value={note.folder_id ?? ""}
              onChange={(event) => props.onChange({ folder_id: event.target.value || null })}
            >
              <option value="">Sem pasta</option>
              {props.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
            </select>
            <span>•</span><span>Markdown</span>
          </div>
        </div>
        <div className="editor-actions">
          <button className={`icon-button ${note.is_favorite ? "is-favorite" : ""}`} onClick={props.onToggleFavorite} title={note.is_favorite ? "Remover das favoritas" : "Marcar como favorita"}>
            <Heart size={17} fill={note.is_favorite ? "currentColor" : "none"} />
          </button>
          <button className="icon-button" onClick={props.onSave} disabled={!props.isDirty || props.isSaving} title="Salvar nota (Ctrl+S)"><Save size={16} /></button>
          <button className="icon-button danger-icon" onClick={props.onDeleteNote} title="Excluir nota"><Trash2 size={16} /></button>
          <div className="view-switch">
            <button className={mode === "edit" ? "view-active" : ""} onClick={() => setMode("edit")} title="Editar"><PencilLine size={15} /></button>
            <button className={mode === "split" ? "view-active" : ""} onClick={() => setMode("split")} title="Edição e visualização"><FilePlus2 size={15} /></button>
            <button className={mode === "preview" ? "view-active" : ""} onClick={() => setMode("preview")} title="Visualizar"><Eye size={15} /></button>
            <button
              ref={fullscreenButtonRef}
              type="button"
              aria-label="Abrir Preview em tela cheia"
              aria-pressed={isPreviewFullscreen}
              title="Abrir Preview em tela cheia"
              onClick={() => setIsPreviewFullscreen(true)}
            ><Expand size={15} /></button>
          </div>
        </div>
      </div>

      <div className="note-relations">
        <div className="relation-group">
          {projectIds.map((id) => {
            const project = props.projects.find((item) => item.id === id);
            return project ? <span className="relation-chip project-chip" key={id}>{project.name}<button aria-label={`Remover projeto ${project.name}`} onClick={() => {
              void props.onRemoveProject(id, note.id).then(() => setProjectIds((ids) => ids.filter((item) => item !== id))).catch((reason: unknown) => setEditorError(String(reason)));
            }}><X size={12} /></button></span> : null;
          })}
          <select aria-label="Associar projeto" value="" onChange={(event) => void addProject(event.target.value)}>
            <option value="">+ Projeto</option>
            {props.projects.filter((project) => !projectIds.includes(project.id)).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </div>
        <div className="relation-group">
          {tagIds.map((id) => {
            const tag = props.tags.find((item) => item.id === id);
            return tag ? <span className="relation-chip tag-chip" key={id} style={{ borderColor: tag.color || undefined }}>{tag.name}<button aria-label={`Remover tag ${tag.name}`} onClick={() => {
              void props.onRemoveTag(note.id, id).then(() => setTagIds((ids) => ids.filter((item) => item !== id))).catch((reason: unknown) => setEditorError(String(reason)));
            }}><X size={12} /></button></span> : null;
          })}
          <select aria-label="Associar tag" value="" onChange={(event) => void addTag(event.target.value)}>
            <option value="">+ Tag</option>
            {props.tags.filter((tag) => !tagIds.includes(tag.id)).map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>
        </div>
      </div>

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
            onChange={(event) => props.onChange({ content: event.target.value })}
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
      <footer className="editor-footer">
        {props.preferences.showStatistics && <EditorStats content={note.content} />}
        <span>{props.isSaving ? "Salvando..." : props.isDirty ? "Salvamento automático pendente" : "Atualizado"}</span>
      </footer>
      {isNotePickerOpen && (
        <div className="note-link-backdrop" onClick={closeNotePicker}>
          <section
            className="note-link-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="note-link-dialog-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeNotePicker();
            }}
          >
            <div className="note-link-dialog-heading">
              <div>
                <h3 id="note-link-dialog-title">
                  {pendingNoteLinkTitle ? "Resolver referência" : "Ligar a outra nota"}
                </h3>
                <p>
                  {pendingNoteLinkTitle
                    ? "Escolha o destino de “" + pendingNoteLinkTitle + "” ou crie uma nota com esse título."
                    : "Escolha uma nota; a ligação usa o ID e sobrevive a renomeações."}
                </p>
              </div>
              <button className="icon-button" aria-label="Fechar" onClick={closeNotePicker}><X size={16} /></button>
            </div>
            {!pendingNoteLinkTitle && (
              <input
                ref={notePickerInputRef}
                className="note-link-search"
                type="search"
                placeholder="Pesquisar notas..."
                value={notePickerQuery}
                onChange={(event) => setNotePickerQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") closeNotePicker();
                }}
                aria-label="Pesquisar notas para ligar"
              />
            )}
            <div className="note-link-results">
              {pendingNoteLinkTitle ? (
                pendingNoteLinkCandidates.length ? (
                  pendingNoteLinkCandidates.map((item) => (
                    <button
                      className="note-link-candidate"
                      key={item.id}
                      disabled={isResolvingNoteLink}
                      onClick={() => void selectPendingNoteLink(item.id)}
                    >
                      <FileText size={15} />
                      <span>
                        <strong>{item.title || "Sem título"}</strong>
                        <small>{describeNoteLinkCandidate(item)}</small>
                      </span>
                    </button>
                  ))
                ) : (
                  <>
                    <p className="note-link-empty">Nenhuma nota corresponde exatamente a essa referência.</p>
                    <button
                      className="note-link-create"
                      disabled={isResolvingNoteLink}
                      onClick={() => void createNoteFromPendingLink()}
                    >
                      <FilePlus2 size={15} />
                      <span>Criar nota “{pendingNoteLinkTitle}”</span>
                    </button>
                  </>
                )
              ) : !availableNotes.length ? (
                <p className="note-link-empty">Não há outras notas disponíveis. Crie outra nota primeiro.</p>
              ) : !notePickerResults.length ? (
                <p className="note-link-empty">Nenhuma nota corresponde à pesquisa.</p>
              ) : notePickerResults.map((item) => (
                <button key={item.id} onClick={() => insertNoteLink(item)}>
                  <FileText size={15} />
                  <span>{item.title || "Sem título"}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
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
