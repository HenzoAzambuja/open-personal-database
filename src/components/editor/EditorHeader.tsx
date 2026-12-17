import type { RefObject } from "react";
import { Expand, Eye, FilePlus2, Heart, PencilLine, Save, Trash2 } from "lucide-react";
import type { Folder } from "../../types/models";
import type { EditorViewMode } from "../../types/preferences";

interface EditorHeaderProps {
  title: string;
  folderId: string | null;
  folders: Folder[];
  isFavorite: boolean;
  isDirty: boolean;
  isSaving: boolean;
  mode: EditorViewMode;
  isPreviewFullscreen: boolean;
  titleInputRef: RefObject<HTMLInputElement | null>;
  fullscreenButtonRef: RefObject<HTMLButtonElement | null>;
  onTitleChange: (title: string) => void;
  onFolderChange: (folderId: string | null) => void;
  onToggleFavorite: () => void;
  onSave: () => void;
  onDeleteNote: () => void;
  onModeChange: (mode: EditorViewMode) => void;
  onOpenFullscreen: () => void;
}

export function EditorHeader({
  title,
  folderId,
  folders,
  isFavorite,
  isDirty,
  isSaving,
  mode,
  isPreviewFullscreen,
  titleInputRef,
  fullscreenButtonRef,
  onTitleChange,
  onFolderChange,
  onToggleFavorite,
  onSave,
  onDeleteNote,
  onModeChange,
  onOpenFullscreen,
}: EditorHeaderProps) {
  return (
    <div className="editor-header">
      <div className="editor-title-area">
        <input
          ref={titleInputRef}
          className="note-title-input"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          aria-label="Título da nota"
          placeholder="Sem título"
        />
        <div className="note-meta">
          <select
            aria-label="Pasta da nota"
            value={folderId ?? ""}
            onChange={(event) => onFolderChange(event.target.value || null)}
          >
            <option value="">Sem pasta</option>
            {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
          <span>•</span><span>Markdown</span>
        </div>
      </div>
      <div className="editor-actions">
        <button className={`icon-button ${isFavorite ? "is-favorite" : ""}`} onClick={onToggleFavorite} title={isFavorite ? "Remover das favoritas" : "Marcar como favorita"}>
          <Heart size={17} fill={isFavorite ? "currentColor" : "none"} />
        </button>
        <button className="icon-button" onClick={onSave} disabled={!isDirty || isSaving} title="Salvar nota (Ctrl+S)"><Save size={16} /></button>
        <button className="icon-button danger-icon" onClick={onDeleteNote} title="Excluir nota"><Trash2 size={16} /></button>
        <div className="view-switch">
          <button className={mode === "edit" ? "view-active" : ""} onClick={() => onModeChange("edit")} title="Editar"><PencilLine size={15} /></button>
          <button className={mode === "split" ? "view-active" : ""} onClick={() => onModeChange("split")} title="Edição e visualização"><FilePlus2 size={15} /></button>
          <button className={mode === "preview" ? "view-active" : ""} onClick={() => onModeChange("preview")} title="Visualizar"><Eye size={15} /></button>
          <button
            ref={fullscreenButtonRef}
            type="button"
            aria-label="Abrir Preview em tela cheia"
            aria-pressed={isPreviewFullscreen}
            title="Abrir Preview em tela cheia"
            onClick={onOpenFullscreen}
          ><Expand size={15} /></button>
        </div>
      </div>
    </div>
  );
}
