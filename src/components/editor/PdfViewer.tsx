import { useEffect, useRef, useState } from "react";
import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import { Minus, Plus } from "lucide-react";
import { clonePdfInput } from "../../lib/pdfData";

GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

export default function PdfViewer({ bytes }: { bytes: Uint8Array }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadedPdf, setLoadedPdf] = useState<{ source: Uint8Array; document: PDFDocumentProxy } | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(800);
  const pdf = loadedPdf?.source === bytes ? loadedPdf.document : null;

  useEffect(() => {
    let active = true;
    const input = clonePdfInput(bytes);
    const loadingTask: PDFDocumentLoadingTask = getDocument({ data: input });
    setLoadedPdf(null);
    setPageNumber(1);
    setPageCount(0);
    setError(null);
    void loadingTask.promise.then((result) => {
      if (!active) return;
      setLoadedPdf({ source: bytes, document: result });
      setPageCount(result.numPages);
    }).catch((reason: unknown) => {
      if (active) setError(`PDF inválido ou corrompido: ${String(reason)}`);
    });
    return () => {
      active = false;
      void loadingTask.destroy().catch((reason: unknown) => {
        console.error("Falha ao liberar os recursos de carregamento do PDF.", reason);
      });
    };
  }, [bytes]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    let renderTask: RenderTask | null = null;
    const canvas = canvasRef.current;
    if (!pdf || !canvas) return;
    void pdf.getPage(pageNumber).then((page) => {
      if (!active) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = fitWidth ? Math.min(2.5, (containerWidth - 32) / baseViewport.width) : zoom;
      const viewport = page.getViewport({ scale: Math.max(0.2, scale) });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas indisponível para renderização do PDF.");
      const task = page.render({ canvas, canvasContext: context, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      renderTask = task;
      return task.promise;
    }).catch((reason: unknown) => { if (active) setError(String(reason)); });
    return () => { active = false; renderTask?.cancel(); };
  }, [pdf, pageNumber, zoom, fitWidth, containerWidth]);

  return <div className="pdf-viewer">
    <nav className="pdf-viewer-toolbar">
      <button disabled={pageNumber <= 1} onClick={() => setPageNumber((value) => value - 1)}>Anterior</button>
      <span>Página {pageNumber} de {pageCount || "…"}</span>
      <button disabled={pageNumber >= pageCount} onClick={() => setPageNumber((value) => value + 1)}>Próxima</button>
      <button onClick={() => setFitWidth(true)}>Largura</button>
      <button onClick={() => { setFitWidth(false); setZoom((value) => Math.max(0.3, value - 0.2)); }}><Minus size={14} /></button>
      <button onClick={() => { setFitWidth(false); setZoom((value) => Math.min(3, value + 0.2)); }}><Plus size={14} /></button>
      {!fitWidth && <span>{Math.round(zoom * 100)}%</span>}
    </nav>
    {error && <p role="alert" className="attachment-viewer-message">{error}</p>}
    <div className="pdf-viewer-canvas" ref={containerRef}><canvas ref={canvasRef} /></div>
  </div>;
}
