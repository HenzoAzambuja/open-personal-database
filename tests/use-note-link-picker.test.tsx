import { useRef, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNoteLinkPicker } from "../src/hooks/useNoteLinkPicker";
import type { Folder, Note, NoteLinkTarget } from "../src/types/models";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type NoteDraftPatch = Partial<Pick<Note, "title" | "content" | "folder_id">>;

const CURRENT_ID = "11111111-1111-4111-8111-111111111111";
const JAVA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SPRING_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function createNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    folder_id: null,
    title: `Nota ${id}`,
    content: "",
    is_favorite: false,
    created_at: "2025-01-01 10:00:00",
    updated_at: "2025-01-01 10:00:00",
    ...overrides,
  };
}

const currentNote = createNote(CURRENT_ID, { title: "Atual", content: "hello world" });
const javaNote = createNote(JAVA_ID, {
  title: "Java",
  content: "Linguagem   Java\nagil",
  folder_id: "folder-1",
  updated_at: "2025-01-02 10:00:00",
});
const springNote = createNote(SPRING_ID, { title: "Spring Boot" });
const allNotes = [currentNote, javaNote, springNote];
const folders: Folder[] = [
  { id: "folder-1", name: "Programação", parent_id: null, created_at: "2025-01-01 10:00:00" },
];

interface HarnessProps {
  updateDraft: (patch: NoteDraftPatch) => void;
  onNavigateNote: (target: NoteLinkTarget) => void;
  resolvePendingNoteLink: (sourceId: string, targetId: string) => Promise<boolean>;
  createNoteFromPendingLink: (sourceId: string) => Promise<boolean>;
}

function PickerHarness(props: HarnessProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [pendingNoteLinkTitle, setPendingNoteLinkTitle] = useState<string | null>(null);
  const picker = useNoteLinkPicker({
    note: currentNote,
    notes: allNotes,
    folders,
    textareaRef,
    pendingNoteLinkTitle,
    setPendingNoteLinkTitle,
    resolvePendingNoteLink: props.resolvePendingNoteLink,
    createNoteFromPendingLink: props.createNoteFromPendingLink,
    updateDraft: props.updateDraft,
    onNavigateNote: props.onNavigateNote,
  });
  return (
    <>
      <textarea ref={textareaRef} defaultValue={currentNote.content} aria-label="Conteúdo" />
      <output aria-label="Aberto">{picker.isNotePickerOpen ? "sim" : "não"}</output>
      <output aria-label="Disponíveis">{picker.availableNotes.map((note) => note.id).join(",")}</output>
      <output aria-label="Resultados">{picker.notePickerResults.map((note) => note.id).join(",")}</output>
      <output aria-label="Candidatos">{picker.pendingNoteLinkCandidates.map((note) => note.id).join(",")}</output>
      <output aria-label="Pendente">{pendingNoteLinkTitle ?? ""}</output>
      <output aria-label="Descrição">{picker.describeNoteLinkCandidate(javaNote)}</output>
      {picker.isNotePickerOpen && (
        <input
          ref={picker.notePickerInputRef}
          aria-label="Pesquisar notas para ligar"
          value={picker.notePickerQuery}
          onChange={(event) => picker.setNotePickerQuery(event.target.value)}
        />
      )}
      <button onClick={picker.openNotePicker}>Abrir seletor</button>
      <button onClick={() => picker.insertNoteLink(javaNote)}>Inserir link</button>
      <button onClick={() => picker.navigateFromPreview({ type: "title", value: "Java" })}>
        Referência Java
      </button>
      <button onClick={() => picker.navigateFromPreview({ type: "id", value: JAVA_ID })}>
        Link por ID
      </button>
      <button onClick={() => void picker.selectPendingNoteLink(JAVA_ID)}>Selecionar candidato</button>
      <button onClick={() => void picker.createNoteFromPendingLinkAction()}>Criar nota pendente</button>
      <button onClick={picker.closeNotePicker}>Fechar seletor</button>
    </>
  );
}

function createHarnessProps() {
  return {
    updateDraft: vi.fn<(patch: NoteDraftPatch) => void>(),
    onNavigateNote: vi.fn<(target: NoteLinkTarget) => void>(),
    resolvePendingNoteLink: vi.fn(async () => true),
    createNoteFromPendingLink: vi.fn(async () => true),
  };
}

describe("useNoteLinkPicker", () => {
  it("inserts the stable link replacing the selection captured on open", async () => {
    const props = createHarnessProps();
    render(<PickerHarness {...props} />);

    const textarea = screen.getByLabelText("Conteúdo") as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(6, 11);

    fireEvent.click(screen.getByRole("button", { name: "Abrir seletor" }));
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("sim"));

    fireEvent.click(screen.getByRole("button", { name: "Inserir link" }));

    expect(props.updateDraft).toHaveBeenCalledWith({
      content: `hello [[note:${JAVA_ID}]]`,
    });
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("não"));
  });

  it("filters available notes by the query and describes candidates", async () => {
    render(<PickerHarness {...createHarnessProps()} />);

    expect(screen.getByLabelText("Disponíveis").textContent).toBe(`${JAVA_ID},${SPRING_ID}`);
    expect(screen.getByLabelText("Descrição").textContent).toBe(
      "Programação · 2025-01-02 10:00:00 · Linguagem Java agil",
    );

    fireEvent.click(screen.getByRole("button", { name: "Abrir seletor" }));
    fireEvent.change(screen.getByLabelText("Pesquisar notas para ligar"), {
      target: { value: "spr" },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Resultados").textContent).toBe(SPRING_ID),
    );
  });

  it("resolves pending title references by selecting or creating the target note", async () => {
    const props = createHarnessProps();
    render(<PickerHarness {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Referência Java" }));
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("sim"));
    expect(screen.getByLabelText("Pendente").textContent).toBe("Java");
    await waitFor(() => expect(screen.getByLabelText("Candidatos").textContent).toBe(JAVA_ID));

    fireEvent.click(screen.getByRole("button", { name: "Selecionar candidato" }));
    await waitFor(() => expect(props.resolvePendingNoteLink).toHaveBeenCalledWith(CURRENT_ID, JAVA_ID));
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("não"));

    fireEvent.click(screen.getByRole("button", { name: "Referência Java" }));
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("sim"));

    fireEvent.click(screen.getByRole("button", { name: "Criar nota pendente" }));
    await waitFor(() => expect(props.createNoteFromPendingLink).toHaveBeenCalledWith(CURRENT_ID));
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("não"));
  });

  it("delegates id targets to onNavigateNote and clears the pending title on close", async () => {
    const props = createHarnessProps();
    render(<PickerHarness {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Link por ID" }));
    expect(props.onNavigateNote).toHaveBeenCalledWith({ type: "id", value: JAVA_ID });
    expect(screen.getByLabelText("Aberto").textContent).toBe("não");

    fireEvent.click(screen.getByRole("button", { name: "Referência Java" }));
    await waitFor(() => expect(screen.getByLabelText("Pendente").textContent).toBe("Java"));

    fireEvent.click(screen.getByRole("button", { name: "Fechar seletor" }));
    await waitFor(() => expect(screen.getByLabelText("Aberto").textContent).toBe("não"));
    expect(screen.getByLabelText("Pendente").textContent).toBe("");
  });
});
