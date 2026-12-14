import { invoke } from "@tauri-apps/api/core";
import type { NoteTemplate, NoteTemplateInput } from "../types/models";

export const templateService = {
  list: () => invoke<NoteTemplate[]>("list_note_templates"),
  create: (input: NoteTemplateInput) => invoke<NoteTemplate>("create_note_template", { input }),
  update: (id: string, input: NoteTemplateInput) =>
    invoke<NoteTemplate>("update_note_template", { id, input }),
  delete: (id: string) => invoke<void>("delete_note_template", { id }),
};
