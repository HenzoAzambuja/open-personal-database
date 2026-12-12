import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, ExternalLink, Eye, FileImage, ImagePlus, Paperclip, Trash2, Upload } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview, type DragDropEvent } from "@tauri-apps/api/webview";
import { attachmentService } from "../../services/attachmentService";
import { canOpenAttachmentExternally, formatFileDate, formatFileSize, isPreviewImage, isPreviewPdf, isPreviewText } from "../../lib/attachments";
import { isDropInsideBounds, uniqueDropPaths } from "../../lib/attachmentDrop";
import type { Attachment } from "../../types/models";

interface AttachmentPanelProps {
  attachments: Attachment[];
  isLoading: boolean;
  isUploading: boolean;
  onUpload: (files: FileList | File[]) => void;
  onUploadPaths: (paths: string[]) => void;
  onUploadError: (message: string) => void;
  onView: (attachment: Attachment) => void;
  onInsertImage: (attachment: Attachment) => void;
  onOpenExternal: (attachment: Attachment) => void;
  onExport: (attachment: Attachment) => void;
  onRemove: (attachment: Attachment) => void;
}

export function AttachmentPanel(props: AttachmentPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const onUploadPathsRef = useRef(props.onUploadPaths);
  const onUploadErrorRef = useRef(props.onUploadError);
  const [isDragging, setIsDragging] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  onUploadPathsRef.current = props.onUploadPaths;
  onUploadErrorRef.current = props.onUploadError;

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const scaleFactor = window.devicePixelRatio || 1;
    let unlisten: (() => void) | null = null;
    const insidePanel = (event: DragDropEvent) => {
      if (event.type === "leave") return false;
      const bounds = panelRef.current?.getBoundingClientRect();
      if (!bounds) return false;
      return isDropInsideBounds(event.position, bounds, scaleFactor);
    };
    const handleDragDrop = (event: { payload: DragDropEvent }) => {
      const payload = event.payload;
      if (payload.type === "leave") {
        setIsDragging(false);
        return;
      }
      const isInside = insidePanel(payload);
      setIsDragging(isInside);
      if (payload.type !== "drop" || !isInside) return;
      const paths = uniqueDropPaths(payload.paths);
      if (paths.length) onUploadPathsRef.current(paths);
    };
    void getCurrentWebview().onDragDropEvent(handleDragDrop).then((stopListening) => {
      if (disposed) stopListening();
      else unlisten = stopListening;
    }).catch((reason: unknown) => {
      if (!disposed) onUploadErrorRef.current(`Não foi possível registrar o arraste de arquivos do Tauri: ${String(reason)}`);
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  return <section ref={panelRef} className={`attachments-panel${isDragging ? " is-dragging" : ""}`}>
    <div className="attachments-heading">
      <div><Paperclip size={15} /><strong>Anexos</strong><span>{props.attachments.length}</span></div>
      <button type="button" className="subtle-button" onClick={() => inputRef.current?.click()} disabled={props.isUploading}>
        <Upload size={14} />{props.isUploading ? "Enviando..." : "Adicionar arquivos"}
      </button>
      <button
        type="button"
        className="subtle-button attachments-collapse-button"
        aria-label={isCollapsed ? "Expandir anexos" : "Recolher anexos"}
        aria-expanded={!isCollapsed}
        aria-controls="attachments-content"
        onClick={() => setIsCollapsed((collapsed) => !collapsed)}
      >
        {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
      <input ref={inputRef} type="file" multiple hidden onChange={(event) => { if (event.currentTarget.files?.length) props.onUpload(event.currentTarget.files); event.currentTarget.value = ""; }} />
    </div>
    <div id="attachments-content" hidden={isCollapsed}>
      {props.isLoading ? <p className="attachment-empty">Carregando...</p> : !props.attachments.length ? (
        <p className="attachment-empty">Solte arquivos aqui ou use Adicionar arquivos.</p>
      ) : <div className="attachment-grid">{props.attachments.map((attachment) => <AttachmentItem key={attachment.id} attachment={attachment} {...props} />)}</div>}
    </div>
  </section>;
}

function AttachmentItem({ attachment, onView, onInsertImage, onOpenExternal, onExport, onRemove }: AttachmentPanelProps & { attachment: Attachment }) {
  const image = isPreviewImage(attachment);
  const canOpenExternally = canOpenAttachmentExternally(attachment);
  const canPreview = image || isPreviewPdf(attachment) || isPreviewText(attachment);
  const extension = attachment.filename.includes(".") ? attachment.filename.split(".").pop()?.toUpperCase() : "FILE";
  return <article className="attachment-card">
    <button className="attachment-card-preview" onClick={() => canPreview && onView(attachment)} disabled={!canPreview} title={canPreview ? "Visualizar" : "Este formato abre externamente"}>
      {image ? <AttachmentThumbnail attachment={attachment} /> : <span className="attachment-file-icon">{isPreviewPdf(attachment) ? "PDF" : extension?.slice(0, 5) || "FILE"}</span>}
    </button>
    <div className="attachment-card-details"><strong title={attachment.filename}>{attachment.filename}</strong>
      <small>{extension} · {formatFileSize(attachment.size_bytes)}</small><small>Adicionado {formatFileDate(attachment.created_at)}</small>
      {!canPreview && <small className="attachment-external-hint">Visualização interna indisponível</small>}
    </div>
    <div className="attachment-card-actions">
      {canPreview && <button aria-label={`Visualizar ${attachment.filename}`} title="Visualizar" onClick={() => onView(attachment)}><Eye size={14} /></button>}
      {image && <button aria-label={`Inserir ${attachment.filename} no Markdown`} title="Inserir no Markdown" onClick={() => onInsertImage(attachment)}><ImagePlus size={14} /></button>}
      <button aria-label={`Abrir ${attachment.filename} externamente`} title={canOpenExternally ? "Abrir externamente" : "Abertura externa bloqueada para SVG ativo"} disabled={!canOpenExternally} onClick={() => onOpenExternal(attachment)}><ExternalLink size={14} /></button>
      <button aria-label={`Exportar ${attachment.filename}`} title="Salvar uma cópia" onClick={() => onExport(attachment)}><Download size={14} /></button>
      <button aria-label={`Remover ${attachment.filename}`} title="Remover" onClick={() => onRemove(attachment)}><Trash2 size={14} /></button>
    </div>
  </article>;
}

function AttachmentThumbnail({ attachment }: { attachment: Attachment }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let active = true;
    let objectUrl: string | null = null;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void attachmentService.get(attachment.id).then((data) => {
        if (!active) return;
        if (!isPreviewImage(data.attachment)) { setSrc("error"); return; }
        objectUrl = URL.createObjectURL(new Blob([new Uint8Array(data.bytes)], { type: data.attachment.mime_type ?? "application/octet-stream" }));
        setSrc(objectUrl);
      }).catch(() => { if (active) setSrc("error"); });
    });
    observer.observe(container);
    return () => { active = false; observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [attachment.id, attachment.mime_type]);
  return <div className="attachment-thumbnail" ref={containerRef}>
    {src && src !== "error" ? <img src={src} alt="" loading="lazy" /> : src === "error" ? <FileImage size={22} /> : <span>Imagem</span>}
  </div>;
}
