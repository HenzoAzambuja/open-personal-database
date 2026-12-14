import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TemplatesDialog } from "../src/components/templates/TemplatesDialog";
import type { Note, NoteTemplate, NoteTemplateInput } from "../src/types/models";

const builtin: NoteTemplate = {
  id: "builtin:study", name: "Estudo", description: "Organização de estudos.", category: "Estudo",
  icon: "GraduationCap", content: "# Estudo\n\n## Resumo", is_builtin: true,
  created_at: "2026-01-01", updated_at: "2026-01-01",
};
const note: Note = {
  id: "note-1", folder_id: null, title: "Minha nota", content: "# Original", is_favorite: false,
  created_at: "2026-01-01", updated_at: "2026-01-01",
};

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function renderDialog(overrides: Partial<React.ComponentProps<typeof TemplatesDialog>> = {}) {
  const onCreate = vi.fn(async (input: NoteTemplateInput) => ({
    ...builtin, ...input, id: "custom-1", is_builtin: false,
  }));
  const onUse = vi.fn(async () => undefined);
  render(<TemplatesDialog
    initialMode="select" initialTemplateId={null} templates={[builtin]} notes={[note]} folders={[]} projects={[]}
    isLoading={false} loadError={null} onClose={vi.fn()} onCreate={onCreate}
    onUpdate={vi.fn(async (_id, input) => ({ ...builtin, ...input, is_builtin: false }))}
    onDelete={vi.fn(async () => undefined)} onUse={onUse} {...overrides}
  />);
  return { onCreate, onUse };
}

describe("TemplatesDialog", () => {
  it("shows a sanitized Markdown preview and creates a note from the selected template", async () => {
    const { onUse } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: /Estudo/ }));
    expect(screen.getByRole("heading", { name: "Estudo" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Criar nota" }));
    await waitFor(() => expect(onUse).toHaveBeenCalledWith(builtin, null, null));
  });

  it("copies an existing note into a new template without changing the note", async () => {
    const { onCreate } = renderDialog({ initialMode: "create" });
    fireEvent.change(screen.getByLabelText("Começar a partir de uma nota"), { target: { value: note.id } });
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe(note.title);
    expect((screen.getByLabelText("Conteúdo Markdown") as HTMLTextAreaElement).value).toBe(note.content);
    fireEvent.click(screen.getByRole("button", { name: "Salvar template" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: note.title, content: note.content })));
    expect(note.content).toBe("# Original");
  });

  it("allows duplicating a native template as a custom template", async () => {
    const { onCreate } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Gerenciar" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Duplicar Estudo" })[0]);
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Estudo (cópia)");
    fireEvent.click(screen.getByRole("button", { name: "Salvar template" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ content: builtin.content })));
  });
});
