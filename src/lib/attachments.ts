import type { Attachment } from "../types/models";

const imageTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const textTypes = new Set(["text/plain", "text/markdown", "text/csv", "application/json"]);

export function isSupportedImageMimeType(mimeType: string | null | undefined) {
  return mimeType !== null && mimeType !== undefined && imageTypes.has(mimeType.toLowerCase());
}

export function isPreviewImage(attachment: Attachment) {
  return isSupportedImageMimeType(attachment.mime_type);
}

export function isPreviewPdf(attachment: Attachment) {
  return attachment.mime_type === "application/pdf";
}

export function isPreviewText(attachment: Attachment) {
  return attachment.mime_type !== null && textTypes.has(attachment.mime_type);
}

export function canOpenAttachmentExternally(attachment: Attachment) {
  const extension = attachment.filename.split(".").pop()?.toLowerCase();
  return attachment.mime_type !== "image/svg+xml" && extension !== "svg";
}

export function formatFileSize(size: number | null) {
  if (size === null || size < 0) return "Tamanho indisponível";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatFileDate(value: string) {
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
