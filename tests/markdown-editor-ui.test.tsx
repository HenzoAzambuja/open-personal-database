import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Editor } from "../src/components/editor/Editor";
import { attachmentService } from "../src/services/attachmentService";
import { DEFAULT_PREFERENCES } from "../src/lib/preferences";
import type { Note } from "../src/types/models";

vi.mock("../src/services/attachmentService", () => ({
  attachmentService: {
    list: vi.fn().mockResolvedValue([]),
    add: vi.fn(),
    addDroppedPath: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    managedPath: vi.fn(),
    export: vi.fn(),
  },
}));

vi.mock("../src/services/noteService", () => ({
  noteService: {
    linkResolutions: vi.fn().mockResolvedValue([]),
    projectIds: vi.fn().mockResolvedValue([]),
    tagIds: vi.fn().mockResolvedValue([]),
  },
}));

vi.stubGlobal("IntersectionObserver", class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
});

afterEach(cleanup);
beforeEach(() => vi.mocked(attachmentService.add).mockReset());

const sourceNote: Note = {
  id: "source-note",
  folder_id: null,
  title: "Source",
  content: "",
  is_favorite: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function renderEditor(options: {
  content?: string;
  mode?: "edit" | "preview" | "split";
  theme?: "light" | "dark";
  notes?: Note[];
  onChange?: ReturnType<typeof vi.fn>;
} = {}) {
  const note = { ...sourceNote, content: options.content ?? "" };
  const onChange = options.onChange ?? vi.fn();
  const view = render(
    <Editor
      note={note}
      notes={options.notes ?? [note]}
      folders={[]}
      projects={[]}
      tags={[]}
      preferences={{ ...DEFAULT_PREFERENCES.editor, defaultViewMode: options.mode ?? "edit", theme: options.theme ?? "dark" }}
      globalTheme="dark"
      isDirty={false}
      isSaving={false}
      backlinks={[]}
      backlinksLoading={false}
      backlinksError={null}
      onChange={onChange}
      onSave={vi.fn()}
      onToggleFavorite={vi.fn()}
      onDeleteNote={vi.fn()}
      onSelectBacklink={vi.fn()}
      onNavigateNote={vi.fn()}
      onResolveNoteLink={vi.fn().mockResolvedValue(undefined)}
      onCreateNoteFromLink={vi.fn().mockResolvedValue(undefined)}
      onAddProject={vi.fn().mockResolvedValue(undefined)}
      onRemoveProject={vi.fn().mockResolvedValue(undefined)}
      onAddTag={vi.fn().mockResolvedValue(undefined)}
      onRemoveTag={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  return { ...view, note, onChange };
}

describe("toolbar and Markdown preview", () => {
  it("applies a selected heading level to the current line", () => {
    const { onChange } = renderEditor({ content: "Meu título" });
    const textarea = screen.getByLabelText("Conteúdo Markdown") as HTMLTextAreaElement;
    textarea.setSelectionRange(0, textarea.value.length);

    fireEvent.change(screen.getByLabelText("Nível do título"), { target: { value: "3" } });

    expect(onChange).toHaveBeenCalledWith({ content: "### Meu título" });
  });

  it("inserts multi-item checklists, configurable GFM tables, and a horizontal rule", () => {
    const checklist = renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Lista de tarefas" }));
    expect(checklist.onChange).toHaveBeenCalledWith({ content: "- [ ] Tarefa 1\n- [ ] Tarefa 2" });
    cleanup();

    const table = renderEditor();
    fireEvent.click(screen.getByLabelText("Inserir tabela"));
    fireEvent.change(screen.getByLabelText("Linhas"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Colunas"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Inserir tabela" }));
    expect(table.onChange).toHaveBeenCalledWith({
      content: "| Coluna 1 | Coluna 2 | Coluna 3 |\n| --- | --- | --- |\n| Conteúdo | Conteúdo | Conteúdo |",
    });
    cleanup();

    const divider = renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Divisor horizontal" }));
    expect(divider.onChange).toHaveBeenCalledWith({ content: "---" });
  });

  it("renders GFM checklists, tables, ordered and nested lists, and saves checkbox changes", () => {
    const content = [
      "- [ ] pending",
      "- [x] completed",
      "",
      "1. First item",
      "   - Nested unordered item",
      "2. Second item",
      "   1. Nested ordered item",
      "",
      "| A | B |",
      "| --- | --- |",
      "| a | b |",
      "",
      "---",
    ].join("\n");
    const { container, onChange } = renderEditor({ content, mode: "preview" });

    const checkboxes = container.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].disabled).toBe(false);
    expect(container.querySelector("table tbody tr td")?.textContent).toBe("a");
    expect(container.querySelectorAll("ol")).toHaveLength(2);
    expect(container.querySelectorAll("ul")).toHaveLength(2);
    expect(container.querySelector("hr")).toBeTruthy();

    fireEvent.click(checkboxes[0]);
    expect(onChange).toHaveBeenCalledWith({ content: content.replace("[ ] pending", "[x] pending") });
  });

  it("inserts an internal link in the stable UUID format using the existing note picker", () => {
    const target: Note = {
      ...sourceNote,
      id: "123e4567-e89b-12d3-a456-426614174000",
      title: "Python",
    };
    const { onChange } = renderEditor({ notes: [sourceNote, target] });

    fireEvent.click(screen.getByRole("button", { name: "Ligar a outra nota" }));
    fireEvent.click(screen.getByRole("button", { name: /Python/ }));

    expect(onChange).toHaveBeenCalledWith({ content: `[[note:${target.id}]]` });
  });

  it("stores an allowed image through the attachment service before inserting its managed reference", async () => {
    const attachment = {
      id: "123e4567-e89b-12d3-a456-426614174001",
      note_id: sourceNote.id,
      filename: "diagram.png",
      file_path: "attachments/managed-image.png",
      mime_type: "image/png",
      size_bytes: 5,
      created_at: "2026-01-01T00:00:00Z",
    };
    let finishUpload: ((result: typeof attachment) => void) | undefined;
    vi.mocked(attachmentService.add).mockReturnValue(new Promise((resolve) => { finishUpload = resolve; }));
    const { container, onChange } = renderEditor({ content: "Texto." });
    const textarea = screen.getByLabelText("Conteúdo Markdown") as HTMLTextAreaElement;
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    const file = new File(["image"], "diagram.png", { type: "image/png" });

    fireEvent.click(screen.getByRole("button", { name: "Inserir imagem do computador" }));
    const imagePicker = container.querySelector<HTMLInputElement>('input[type="file"][accept^="image/png"]');
    expect(imagePicker).toBeTruthy();
    fireEvent.change(imagePicker as HTMLInputElement, { target: { files: [file] } });

    await waitFor(() => expect(attachmentService.add).toHaveBeenCalledWith(sourceNote.id, file));
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("attachment:") }));
    finishUpload?.(attachment);

    await waitFor(() => expect(onChange).toHaveBeenCalledWith({
      content: `Texto.\n\n![diagram.png](attachment:${attachment.id})`,
    }));
  });

  it("does not upload or modify the note when the selected image format is unsupported", () => {
    const { container, onChange } = renderEditor();
    const file = new File(["svg"], "active.svg", { type: "image/svg+xml" });
    fireEvent.click(screen.getByRole("button", { name: "Inserir imagem do computador" }));
    const imagePicker = container.querySelector<HTMLInputElement>('input[type="file"][accept^="image/png"]');
    fireEvent.change(imagePicker as HTMLInputElement, { target: { files: [file] } });

    expect(attachmentService.add).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Formato de imagem inválido");
  });

  it("leaves Markdown unchanged when image selection is cancelled or the upload fails", async () => {
    const { container, onChange } = renderEditor({ content: "Sem alteração" });
    const imagePicker = container.querySelector<HTMLInputElement>('input[type="file"][accept^="image/png"]');
    fireEvent.click(screen.getByRole("button", { name: "Inserir imagem do computador" }));
    fireEvent.change(imagePicker as HTMLInputElement, { target: { files: [] } });
    expect(attachmentService.add).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();

    vi.mocked(attachmentService.add).mockRejectedValueOnce(new Error("Falha de armazenamento"));
    fireEvent.click(screen.getByRole("button", { name: "Inserir imagem do computador" }));
    fireEvent.change(imagePicker as HTMLInputElement, {
      target: { files: [new File(["image"], "diagram.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Falha de armazenamento"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(["light", "dark"] as const)("preserves ordered list markup in the %s editor theme", (theme) => {
    const { container } = renderEditor({ content: "1. First\n2. Second", mode: "preview", theme });
    expect(container.querySelector(".editor")?.getAttribute("data-editor-theme")).toBe(theme);
    expect(container.querySelectorAll("ol > li")).toHaveLength(2);
  });
});
