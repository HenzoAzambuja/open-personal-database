import { lazy, Suspense, useEffect, useState } from "react";
import { attachmentService } from "../../services/attachmentService";
import { formatFileSize, isPreviewImage, isPreviewPdf, isPreviewText } from "../../lib/attachments";
import type { Attachment } from "../../types/models";
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";

const PdfViewer = lazy(() => import("./PdfViewer"));

interface AttachmentViewerProps {
  attachments: Attachment[];
  selected: Attachment;
  onSelect: (attachment: Attachment) => void;
  onClose: () => void;
}

type AttachmentPreview =
  | { attachmentId: string; kind: "image"; objectUrl: string }
  | { attachmentId: string; kind: "pdf"; bytes: Uint8Array }
  | { attachmentId: string; kind: "text"; content: string };

export function AttachmentViewer({ attachments, selected, onSelect, onClose }: AttachmentViewerProps) {
  const [preview, setPreview] = useState<AttachmentPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [dimensions, setDimensions] = useState<string | null>(null);
  const index = attachments.findIndex((item) => item.id === selected.id);
  const currentPreview = preview?.attachmentId === selected.id ? preview : null;

  useEffect(() => {
    let active = true;
    let nextUrl: string | null = null;
    setLoading(true);
    setError(null);
    setPreview(null);
    setDimensions(null);
    void attachmentService.get(selected.id).then((data) => {
      if (!active) return;
      const value = new Uint8Array(data.bytes);
      if (isPreviewImage(data.attachment)) {
        nextUrl = URL.createObjectURL(new Blob([value], { type: data.attachment.mime_type ?? "application/octet-stream" }));
        setPreview({ attachmentId: selected.id, kind: "image", objectUrl: nextUrl });
      } else if (isPreviewPdf(data.attachment)) {
        setPreview({ attachmentId: selected.id, kind: "pdf", bytes: value });
      } else if (isPreviewText(data.attachment)) {
        if (value.byteLength > 5 * 1024 * 1024) throw new Error("A visualização de texto é limitada a 5 MiB.");
        setPreview({ attachmentId: selected.id, kind: "text", content: new TextDecoder("utf-8", { fatal: true }).decode(value) });
      } else {
        throw new Error("Este formato não pode ser visualizado com segurança. Use Abrir externamente ou Exportar.");
      }
    }).catch((reason: unknown) => {
      if (active) setError(String(reason));
    }).finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      if (nextUrl) URL.revokeObjectURL(nextUrl);
    };
  }, [selected.id]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft" && index > 0) onSelect(attachments[index - 1]);
      if (event.key === "ArrowRight" && index < attachments.length - 1) onSelect(attachments[index + 1]);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [attachments, index, onClose, onSelect]);

  return (
    <div className="attachment-viewer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="attachment-viewer" role="dialog" aria-modal="true" aria-label={`Visualizar ${selected.filename}`}>
        <header className="attachment-viewer-header">
          <div><strong>{selected.filename}</strong><small>{formatFileSize(selected.size_bytes)}{dimensions ? ` · ${dimensions}` : ""}</small></div>
          <button className="icon-button" aria-label="Fechar visualizador" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="attachment-viewer-content">
          {loading && <p className="attachment-viewer-message">Carregando anexo...</p>}
          {error && <p className="attachment-viewer-message" role="alert">{error}</p>}
          {!loading && !error && currentPreview?.kind === "image" && <ImageViewer src={currentPreview.objectUrl} alt={selected.filename} onDimensions={setDimensions} />}
          {!loading && !error && currentPreview?.kind === "pdf" && <Suspense fallback={<p className="attachment-viewer-message">Carregando visualizador PDF...</p>}><PdfViewer key={selected.id} bytes={currentPreview.bytes} /></Suspense>}
          {!loading && !error && currentPreview?.kind === "text" && <pre className="attachment-text-preview">{currentPreview.content}</pre>}
        </div>
        {attachments.length > 1 && <footer className="attachment-viewer-navigation">
          <button className="subtle-button" disabled={index <= 0} onClick={() => onSelect(attachments[index - 1])}><ChevronLeft size={15} />Anterior</button>
          <span>{index + 1} / {attachments.length}</span>
          <button className="subtle-button" disabled={index >= attachments.length - 1} onClick={() => onSelect(attachments[index + 1])}>Próximo<ChevronRight size={15} /></button>
        </footer>}
      </section>
    </div>
  );
}

function ImageViewer({ src, alt, onDimensions }: { src: string; alt: string; onDimensions: (value: string) => void }) {
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState(false);
  return <div className="image-viewer">
    <div className="viewer-zoom-controls">
      <button aria-label="Diminuir zoom" onClick={() => setZoom((value) => Math.max(0.2, value - 0.2))}><Minus size={15} /></button>
      <button onClick={() => setZoom(1)}>Ajustar</button><span>{Math.round(zoom * 100)}%</span>
      <button aria-label="Aumentar zoom" onClick={() => setZoom((value) => Math.min(5, value + 0.2))}><Plus size={15} /></button>
    </div>
    <div className="image-viewer-canvas">{error ? <p className="attachment-viewer-message">A imagem está inválida ou corrompida.</p> : <img src={src} alt={alt} onLoad={(event) => onDimensions(`${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}px`)} onError={() => setError(true)} style={{ transform: `scale(${zoom})` }} />}</div>
  </div>;
}

