import { useCallback, useEffect, useRef, useState } from "react";
import { save as chooseSavePath } from "@tauri-apps/plugin-dialog";
import { attachmentService } from "../services/attachmentService";
import type { Attachment } from "../types/models";

interface UploadItem {
  name: string;
  upload: () => Promise<Attachment>;
  onUploaded?: (attachment: Attachment) => void;
}

export function useNoteAttachments(noteId: string | null, onError: (message: string) => void) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachmentStatus, setAttachmentStatus] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingAttachments, setIsLoadingAttachments] = useState(false);
  const [viewerAttachment, setViewerAttachment] = useState<Attachment | null>(null);
  const currentNoteIdRef = useRef(noteId);
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  currentNoteIdRef.current = noteId;

  const refreshAttachments = useCallback(async (targetNoteId: string): Promise<void> => {
    const nextAttachments = await attachmentService.list(targetNoteId);
    if (currentNoteIdRef.current === targetNoteId) setAttachments(nextAttachments);
  }, []);

  useEffect(() => {
    setAttachmentStatus(null);
    if (!noteId) {
      setAttachments([]);
      setViewerAttachment(null);
      setIsLoadingAttachments(false);
      return;
    }
    let active = true;
    setIsLoadingAttachments(true);
    setAttachments([]);
    void attachmentService.list(noteId).then((nextAttachments) => {
      if (active) setAttachments(nextAttachments);
    }).catch((reason: unknown) => {
      if (active) onError(`Não foi possível carregar anexos: ${String(reason)}`);
    }).finally(() => {
      if (active) setIsLoadingAttachments(false);
    });
    return () => { active = false; };
  }, [noteId, onError]);

  const queueUploads = useCallback((targetNoteId: string, items: UploadItem[]): void => {
    const processBatch = async (): Promise<void> => {
      setIsUploading(true);
      onError("");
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
        await refreshAttachments(targetNoteId);
      } catch (reason) {
        failures.push(`Falha ao atualizar a lista: ${String(reason)}`);
      }
      if (currentNoteIdRef.current === targetNoteId) {
        if (uploaded) setAttachmentStatus(`${uploaded} arquivo(s) adicionado(s).`);
        if (failures.length) onError(`Falha em ${failures.length} item(ns): ${failures.join("; ")}`);
      }
      setIsUploading(false);
    };
    const queuedBatch = uploadQueueRef.current.then(processBatch, processBatch);
    uploadQueueRef.current = queuedBatch.catch((reason: unknown) => {
      if (currentNoteIdRef.current === targetNoteId) onError(`Falha inesperada no upload: ${String(reason)}`);
    });
  }, [onError, refreshAttachments]);

  const uploadFiles = useCallback((files: FileList | File[]): void => {
    if (!noteId || !files.length) return;
    const targetNoteId = noteId;
    queueUploads(targetNoteId, Array.from(files, (file) => ({
      name: file.name,
      upload: () => {
        if (file.size > 50 * 1024 * 1024) return Promise.reject(new Error("Excede o limite de 50 MiB."));
        return attachmentService.add(targetNoteId, file);
      },
    })));
  }, [noteId, queueUploads]);

  const uploadDroppedPaths = useCallback((paths: string[]): void => {
    if (!noteId || !paths.length) return;
    const targetNoteId = noteId;
    queueUploads(targetNoteId, paths.map((path) => ({
      name: path.split(/[\\/]/).pop() || path,
      upload: () => attachmentService.addDroppedPath(targetNoteId, path),
    })));
  }, [noteId, queueUploads]);

  const openExternally = useCallback(async (attachment: Attachment): Promise<void> => {
    try {
      await attachmentService.openExternally(attachment.id);
    } catch (reason) {
      onError(`Falha ao abrir anexo externamente: ${String(reason)}`);
    }
  }, [onError]);

  const exportAttachment = useCallback(async (attachment: Attachment): Promise<void> => {
    try {
      const destination = await chooseSavePath({ defaultPath: attachment.filename, title: "Salvar cópia do anexo" });
      if (destination) await attachmentService.export(attachment.id, destination);
    } catch (reason) {
      onError(`Falha ao exportar anexo: ${String(reason)}`);
    }
  }, [onError]);

  const removeAttachment = useCallback(async (attachment: Attachment): Promise<void> => {
    if (!noteId || !window.confirm(`Remover o anexo "${attachment.filename}"?`)) return;
    try {
      await attachmentService.delete(attachment.id);
      await refreshAttachments(noteId);
    } catch (reason) {
      onError(`Falha ao remover anexo: ${String(reason)}`);
    }
  }, [noteId, onError, refreshAttachments]);

  const queueAttachment = useCallback((targetNoteId: string, item: UploadItem): void => {
    queueUploads(targetNoteId, [item]);
  }, [queueUploads]);

  return {
    attachments,
    attachmentStatus,
    isUploading,
    isLoadingAttachments,
    viewerAttachment,
    setViewerAttachment,
    refreshAttachments,
    queueAttachment,
    uploadFiles,
    uploadDroppedPaths,
    openExternally,
    exportAttachment,
    removeAttachment,
  };
}
