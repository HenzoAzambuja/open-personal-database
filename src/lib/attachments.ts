import type { Attachment } from "../types/models";

const imageTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const textTypes = new Set(["text/plain", "text/markdown", "text/csv", "application/json"]);
const externalTypes: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  json: "application/json",
};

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
  return extension !== undefined && externalTypes[extension] === attachment.mime_type;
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
