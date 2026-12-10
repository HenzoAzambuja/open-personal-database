import { invoke } from "@tauri-apps/api/core";
import type { Attachment, AttachmentData } from "../types/models";

export const attachmentService = {
  list: (noteId: string) =>
    invoke<Attachment[]>("list_note_attachments", { noteId }),
  add: async (noteId: string, file: File) =>
    invoke<Attachment>("add_attachment", {
      noteId,
      filename: file.name,
      mimeType: file.type || null,
      bytes: Array.from(new Uint8Array(await file.arrayBuffer())),
    }),
  get: (id: string) => invoke<AttachmentData>("get_attachment", { id }),
  delete: (id: string) => invoke<void>("delete_attachment", { id }),
};
