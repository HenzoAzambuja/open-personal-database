import { invoke } from "@tauri-apps/api/core";
import type { Attachment, AttachmentData } from "../types/models";

export const attachmentService = {
  list: (noteId: string) =>
    invoke<Attachment[]>("list_note_attachments", { noteId }),
  add: async (noteId: string, file: File) =>
    invoke<Attachment>("add_attachment", new Uint8Array(await file.arrayBuffer()), {
      headers: {
        "x-note-id": noteId,
        "x-file-name": encodeURIComponent(file.name),
        "x-file-mime": file.type,
      },
    }),
  addDroppedPath: (noteId: string, sourcePath: string) =>
    invoke<Attachment>("add_dropped_attachment", { noteId, sourcePath }),
  get: async (id: string): Promise<AttachmentData> => {
    const [attachment, bytes] = await Promise.all([
      invoke<Attachment>("get_attachment_metadata", { id }),
      invoke<ArrayBuffer>("get_attachment", { id }),
    ]);
    return { attachment, bytes: new Uint8Array(bytes) };
  },
  openExternally: (id: string) => invoke<void>("open_attachment_externally", { id }),
  export: (id: string, destination: string) =>
    invoke<void>("export_attachment", { id, destination }),
  delete: (id: string) => invoke<void>("delete_attachment", { id }),
};
