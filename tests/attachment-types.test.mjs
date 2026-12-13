import test from "node:test";
import assert from "node:assert/strict";
import {
  formatFileDate,
  formatFileSize,
  canOpenAttachmentExternally,
  isPreviewImage,
  isPreviewPdf,
  isPreviewText,
} from "../src/lib/attachments.ts";
import { isDropInsideBounds, uniqueDropPaths } from "../src/lib/attachmentDrop.ts";
import { clonePdfInput } from "../src/lib/pdfData.ts";

function attachment(mime_type) {
  return { id: "id", note_id: "note", filename: "file", file_path: "attachments/file", mime_type, size_bytes: null, created_at: "" };
}

test("preview classification allows only supported raster images, PDFs, and text formats", () => {
  assert.equal(isPreviewImage(attachment("image/webp")), true);
  assert.equal(isPreviewImage(attachment("image/svg+xml")), false);
  assert.equal(isPreviewPdf(attachment("application/pdf")), true);
  assert.equal(isPreviewText(attachment("application/json")), true);
  assert.equal(isPreviewText(attachment("application/vnd.openxmlformats-officedocument.wordprocessingml.document")), false);
  assert.equal(canOpenAttachmentExternally({ ...attachment("application/pdf"), filename: "file.pdf" }), true);
  assert.equal(canOpenAttachmentExternally({ ...attachment("application/octet-stream"), filename: "file.exe" }), false);
  assert.equal(canOpenAttachmentExternally({ ...attachment("application/pdf"), filename: "file.html" }), false);
  assert.equal(canOpenAttachmentExternally({ ...attachment("application/octet-stream"), filename: "file.pdf" }), false);
  assert.equal(canOpenAttachmentExternally(attachment("image/svg+xml")), false);
  assert.equal(canOpenAttachmentExternally({ ...attachment(null), filename: "legacy.SVG" }), false);
});

test("native drop coordinates are scaled and duplicate paths are processed once per event", () => {
  const bounds = { left: 10, top: 20, right: 100, bottom: 120 };
  assert.equal(isDropInsideBounds({ x: 100, y: 200 }, bounds, 2), true);
  assert.equal(isDropInsideBounds({ x: 202, y: 200 }, bounds, 2), false);
  assert.equal(isDropInsideBounds({ x: 20, y: 40 }, bounds, 0), false);
  assert.deepEqual(uniqueDropPaths(["a.pdf", "a.pdf", "b.txt"]), ["a.pdf", "b.txt"]);
});

test("PDF.js receives an owned byte buffer and leaves the source reusable", () => {
  const source = new Uint8Array([37, 80, 68, 70]);
  const firstLoad = clonePdfInput(source);
  const secondLoad = clonePdfInput(source);
  assert.notEqual(firstLoad.buffer, source.buffer);
  assert.notEqual(secondLoad.buffer, source.buffer);
  assert.notEqual(firstLoad.buffer, secondLoad.buffer);
  firstLoad[0] = 0;
  assert.deepEqual(Array.from(source), [37, 80, 68, 70]);
});

test("file size and date formatters handle missing and invalid values", () => {
  assert.equal(formatFileSize(null), "Tamanho indisponível");
  assert.equal(formatFileSize(0), "0 B");
  assert.equal(formatFileSize(1536), "1.5 KB");
  assert.equal(formatFileDate("bad-date"), "bad-date");
});
