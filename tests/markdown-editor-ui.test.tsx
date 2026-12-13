import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { save as chooseSavePath } from "@tauri-apps/plugin-dialog";
import { Editor } from "../src/components/editor/Editor";
import { attachmentService } from "../src/services/attachmentService";
import { DEFAULT_PREFERENCES } from "../src/lib/preferences";
import type { Note } from "../src/types/models";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: vi.fn().mockResolvedValue("C:/exports/proof.txt"),
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/attachmentService", () => ({
  attachmentService: {
    list: vi.fn().mockResolvedValue([]),
    add: vi.fn(),
    addDroppedPath: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    openExternally: vi.fn().mockResolvedValue(undefined),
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
  theme?: "auto" | "light" | "dark";
  globalTheme?: "light" | "dark";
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
      globalTheme={options.globalTheme ?? "dark"}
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
  it("opens the fullscreen overlay beside the view modes and restores the same editor and note", () => {
    const content = [
      "# Current note",
      "",
      "- [ ] Overlay task",
      "",
      "| Column | Value |",
      "| --- | --- |",
      "| A | B |",
      "",
      ":::toggle Details",
      "Toggle content",
      ":::",
      "",
      "[External link](https://example.test)",
    ].join("\n");
    const { container, note, onChange } = renderEditor({ content, mode: "split" });
    const editor = container.querySelector(".editor");
    const textarea = screen.getByLabelText("Conteúdo Markdown");
    const fullscreenButton = screen.getByRole("button", { name: "Abrir Preview em tela cheia" });

    expect(fullscreenButton.closest(".view-switch")).toBeTruthy();
    fireEvent.click(fullscreenButton);

    const overlay = screen.getByRole("dialog", { name: "Preview em tela cheia" });
    expect(overlay.getAttribute("data-editor-theme")).toBe("dark");
    expect(overlay.querySelector("h1")?.textContent).toBe("Current note");
    expect(overlay.querySelector("table tbody td")?.textContent).toBe("A");
    expect(overlay.querySelector("details.markdown-toggle summary")?.textContent).toBe("Details");
    expect(overlay.querySelector('a[href="https://example.test"]')).toBeTruthy();
    expect(document.querySelectorAll(".markdown-preview")).toHaveLength(1);
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(overlay.querySelector<HTMLInputElement>("input[data-task-index]") as HTMLInputElement);
    expect(onChange).toHaveBeenCalledWith({ content: content.replace("[ ] Overlay task", "[x] Overlay task") });
    onChange.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Fechar Preview em tela cheia" }));
    expect(screen.queryByRole("dialog", { name: "Preview em tela cheia" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(container.querySelector(".editor")).toBe(editor);
    expect(container.querySelector(".editor-body")?.classList.contains("mode-split")).toBe(true);
    expect(screen.getByLabelText("Conteúdo Markdown")).toBe(textarea);
    expect((screen.getByLabelText("Título da nota") as HTMLInputElement).value).toBe(note.title);

    fireEvent.change(textarea, { target: { value: "Edited after closing" } });
    expect(onChange).toHaveBeenCalledWith({ content: "Edited after closing" });
  });

  it("closes only the active fullscreen overlay with Escape", () => {
    const { container } = renderEditor({ content: "# Preserved" });
    const editor = container.querySelector(".editor");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Preview em tela cheia" })).toBeNull();
    expect(container.querySelector(".editor")).toBe(editor);

    fireEvent.click(screen.getByRole("button", { name: "Abrir Preview em tela cheia" }));
    expect(screen.getByRole("dialog", { name: "Preview em tela cheia" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Preview em tela cheia" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect((screen.getByLabelText("Conteúdo Markdown") as HTMLTextAreaElement).value).toBe("# Preserved");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".editor")).toBe(editor);
  });

  it.each([
    { theme: "light" as const, globalTheme: "dark" as const, expectedTheme: "light" },
    { theme: "dark" as const, globalTheme: "light" as const, expectedTheme: "dark" },
    { theme: "auto" as const, globalTheme: "light" as const, expectedTheme: "light" },
    { theme: "auto" as const, globalTheme: "dark" as const, expectedTheme: "dark" },
  ])("applies the resolved $expectedTheme theme in fullscreen", ({ theme, globalTheme, expectedTheme }) => {
    renderEditor({ theme, globalTheme });
    fireEvent.click(screen.getByRole("button", { name: "Abrir Preview em tela cheia" }));
    expect(screen.getByRole("dialog", { name: "Preview em tela cheia" }).getAttribute("data-editor-theme"))
      .toBe(expectedTheme);
    fireEvent.click(screen.getByRole("button", { name: "Fechar Preview em tela cheia" }));
  });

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

  it("inserts a Markdown toggle from the toolbar", () => {
    const { onChange, unmount } = renderEditor();
    const persistedContent = ":::toggle Título\n\nConteúdo\n:::";
    fireEvent.click(screen.getByRole("button", { name: "Inserir Toggle" }));

    expect(onChange).toHaveBeenCalledWith({ content: persistedContent });
    unmount();
    const reopened = renderEditor({ content: persistedContent, mode: "preview" });
    expect(reopened.container.querySelector("details.markdown-toggle summary")?.textContent).toBe("Título");
    expect(reopened.container.querySelector("details.markdown-toggle p")?.textContent).toBe("Conteúdo");
  });

  it("renders nested toggles with GFM content, special title characters, and stable Markdown", () => {
    const content = [
      ':::toggle R&D: "A" & B > C',
      "# Internal heading",
      "",
      "- [ ] first task",
      "- [x] completed task",
      "",
      "| Column |",
      "| --- |",
      "| value |",
      "",
      "[link](https://example.test)",
      "![diagram](attachment:123e4567-e89b-12d3-a456-426614174000)",
      "",
      ":::toggle Nested block",
      "**bold text**",
      ":::",
      ":::",
    ].join("\n");
    const { container, onChange, unmount } = renderEditor({ content, mode: "preview" });
    const toggles = container.querySelectorAll<HTMLDetailsElement>("details.markdown-toggle");

    expect(toggles).toHaveLength(2);
    expect(toggles[0].querySelector("summary")?.textContent).toBe('R&D: "A" & B > C');
    expect(toggles[0].querySelector("h1")?.textContent).toBe("Internal heading");
    expect(toggles[0].querySelectorAll("input[data-task-index]")).toHaveLength(2);
    expect(toggles[0].querySelector("table td")?.textContent).toBe("value");
    expect(toggles[0].querySelector('a[href="https://example.test"]')).toBeTruthy();
    expect(toggles[0].querySelector('img[src="#attachment-preview/123e4567-e89b-12d3-a456-426614174000"]')).toBeTruthy();
    expect(toggles[0].querySelector("details.markdown-toggle details.markdown-toggle strong")?.textContent).toBe("bold text");

    fireEvent.click(toggles[0].querySelector<HTMLInputElement>("input[data-task-index]") as HTMLInputElement);
    expect(onChange).toHaveBeenCalledWith({ content: content.replace("[ ] first task", "[x] first task") });
    onChange.mockClear();
    fireEvent.click(toggles[0].querySelector("summary") as HTMLElement);
    expect(toggles[0].open).toBe(true);
    fireEvent.click(toggles[0].querySelector("summary") as HTMLElement);
    expect(toggles[0].open).toBe(false);
    expect(onChange).not.toHaveBeenCalled();

    unmount();
    const reopened = renderEditor({ content, mode: "preview" });
    expect(reopened.container.querySelectorAll("details.markdown-toggle")).toHaveLength(2);
    expect(reopened.container.querySelector("details.markdown-toggle[open]")).toBeNull();
  });

  it("renders empty toggles and ignores toggle delimiters inside fenced code", () => {
    const content = [
      ":::toggle",
      ":::",
      ":::toggle Code example",
      "```markdown",
      ":::toggle not nested",
      ":::",
      "```",
      ":::",
    ].join("\n");
    const { container } = renderEditor({ content, mode: "preview" });
    const toggles = container.querySelectorAll<HTMLDetailsElement>("details.markdown-toggle");

    expect(toggles).toHaveLength(2);
    expect(toggles[0].querySelector("summary")?.textContent).toBe("Toggle");
    expect(toggles[0].children).toHaveLength(1);
    expect(toggles[1].querySelectorAll("details.markdown-toggle")).toHaveLength(0);
    expect(toggles[1].querySelector("pre code")?.textContent).toContain(":::toggle not nested");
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

  it("renders and updates independent checklist items inside table cells", () => {
    const content = [
      "- [ ] Outside table",
      "",
      "| A | B |",
      "| --- | --- |",
      "| - [ ] First<br>- [x] Second | [ ] Third |",
      "| [ ] Fourth | - [ ] Fifth |",
    ].join("\n");
    const { container, onChange } = renderEditor({ content, mode: "preview" });
    const checkboxes = container.querySelectorAll<HTMLInputElement>("input[data-task-index]");

    expect(checkboxes).toHaveLength(6);
    expect(Array.from(checkboxes, (checkbox) => checkbox.checked)).toEqual([false, false, true, false, false, false]);
    expect(container.querySelectorAll("table tbody tr")).toHaveLength(2);

    fireEvent.click(checkboxes[2]);
    expect(onChange).toHaveBeenNthCalledWith(1, { content: content.replace("[x] Second", "[ ] Second") });
    const afterSecond = content.replace("[x] Second", "[ ] Second");
    fireEvent.click(container.querySelectorAll<HTMLInputElement>("input[data-task-index]")[4]);
    expect(onChange).toHaveBeenNthCalledWith(2, {
      content: afterSecond.replace("[ ] Fourth", "[x] Fourth"),
    });
    fireEvent.click(container.querySelectorAll<HTMLInputElement>("input[data-task-index]")[0]);
    expect(onChange).toHaveBeenNthCalledWith(3, {
      content: afterSecond.replace("[ ] Fourth", "[x] Fourth").replace("[ ] Outside table", "[x] Outside table"),
    });
  });

  it("collapses attachments without losing items or upload, view, open, export, and delete actions", async () => {
    const attachment = {
      id: "123e4567-e89b-12d3-a456-426614174001",
      note_id: sourceNote.id,
      filename: "proof.txt",
      file_path: "attachments/proof.txt",
      mime_type: "text/plain",
      size_bytes: 128,
      created_at: "2026-01-01T00:00:00Z",
    };
    const uploadedAttachment = { ...attachment, id: "123e4567-e89b-12d3-a456-426614174002", filename: "new.txt" };
    vi.mocked(attachmentService.list)
      .mockResolvedValueOnce([attachment])
      .mockResolvedValueOnce([attachment, uploadedAttachment])
      .mockResolvedValueOnce([uploadedAttachment]);
    vi.mocked(attachmentService.add).mockResolvedValueOnce(uploadedAttachment);
    vi.mocked(attachmentService.get).mockResolvedValueOnce({
      attachment,
      bytes: Array.from(new TextEncoder().encode("Preview content")),
    });
    vi.mocked(attachmentService.openExternally).mockResolvedValueOnce(undefined);
    vi.mocked(attachmentService.export).mockResolvedValueOnce(undefined);
    vi.mocked(attachmentService.delete).mockResolvedValueOnce(undefined);
    const { container } = renderEditor();
    const panelContent = await waitFor(() => {
      const element = container.querySelector<HTMLElement>("#attachments-content");
      expect(element?.querySelector(".attachment-card")).toBeTruthy();
      return element;
    });

    fireEvent.click(screen.getByRole("button", { name: "Recolher anexos" }));
    expect(panelContent?.hidden).toBe(true);
    expect(panelContent?.querySelector(".attachment-card")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Adicionar arquivos/ })).toBeTruthy();

    const upload = new File(["new file"], "new.txt", { type: "text/plain" });
    const uploadInput = container.querySelector<HTMLInputElement>('input[type="file"][multiple]');
    fireEvent.change(uploadInput as HTMLInputElement, { target: { files: [upload] } });
    await waitFor(() => expect(attachmentService.add).toHaveBeenCalledWith(sourceNote.id, upload));
    expect(panelContent?.hidden).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Expandir anexos" }));
    expect(panelContent?.hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Visualizar proof.txt" }));
    expect(await screen.findByRole("dialog", { name: "Visualizar proof.txt" })).toBeTruthy();
    expect(await screen.findByText("Preview content")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar visualizador" }));

    fireEvent.click(screen.getByRole("button", { name: "Abrir proof.txt externamente" }));
    await waitFor(() => expect(attachmentService.openExternally).toHaveBeenCalledWith(attachment.id));
    fireEvent.click(screen.getByRole("button", { name: "Exportar proof.txt" }));
    await waitFor(() => expect(attachmentService.export).toHaveBeenCalledWith(attachment.id, "C:/exports/proof.txt"));

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remover proof.txt" }));
    await waitFor(() => expect(attachmentService.delete).toHaveBeenCalledWith(attachment.id));
    expect(chooseSavePath).toHaveBeenCalledWith({ defaultPath: attachment.filename, title: "Salvar cópia do anexo" });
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
