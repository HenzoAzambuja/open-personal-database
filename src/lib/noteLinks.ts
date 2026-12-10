export type NoteLinkTarget =
  | { type: "id"; value: string }
  | { type: "title"; value: string };

export interface LinkableNote {
  id: string;
  title: string;
}

export type PreviewLinkAction =
  | { type: "note-id"; id: string }
  | { type: "note-title"; title: string }
  | { type: "anchor"; id: string }
  | { type: "external"; url: URL }
  | { type: "blocked"; message: string };

export interface PreviewLinkHandlers {
  navigateNote: (target: NoteLinkTarget) => void;
  navigateAnchor: (id: string) => boolean;
  openExternal: (url: URL) => Promise<void>;
  reportError: (message: string) => void;
}

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const markdownPunctuation = new Set(["\\", "`", "*", "_", "{", "}", "[", "]", "(", ")", "#", "+", "-", ".", "!", "|", ">", "~"]);

function escapeMarkdownLabel(label: string) {
  return Array.from(label, (character) =>
    markdownPunctuation.has(character) ? `\\${character}` : character,
  ).join("");
}

export function createStableNoteLink(noteId: string): string {
  if (!uuidPattern.test(noteId)) {
    throw new Error("O ID da nota não é um UUID válido.");
  }
  return `[[note:${noteId}]]`;
}

export function insertNoteLinkAtRange(
  content: string,
  noteId: string,
  start: number,
  end: number,
): { content: string; cursor: number } {
  const link = createStableNoteLink(noteId);
  const safeStart = Math.min(Math.max(start, 0), content.length);
  const safeEnd = Math.min(Math.max(end, safeStart), content.length);
  return {
    content: content.slice(0, safeStart) + link + content.slice(safeEnd),
    cursor: safeStart + link.length,
  };
}

export function renderWikiLinkTarget(target: string, notes: readonly LinkableNote[]): string {
  const stableLink = /^note:([0-9a-f-]{36})$/i.exec(target.trim());
  if (stableLink && uuidPattern.test(stableLink[1])) {
    const id = stableLink[1];
    const linkedNote = notes.find((item) => item.id === id);
    const label = escapeMarkdownLabel(linkedNote?.title || "Nota não encontrada");
    return `[${label}](#note-id/${encodeURIComponent(id)})`;
  }
  const title = target.trim();
  return `[${escapeMarkdownLabel(title)}](#note/${encodeURIComponent(title)})`;
}

export function classifyPreviewHref(href: string | null): PreviewLinkAction {
  const value = href?.trim();
  if (!value) {
    return { type: "blocked", message: "Este link não possui um destino válido." };
  }

  if (value.startsWith("#note-id/")) {
    try {
      const id = decodeURIComponent(value.slice("#note-id/".length));
      return uuidPattern.test(id)
        ? { type: "note-id", id }
        : { type: "blocked", message: "A ligação interna contém um ID inválido." };
    } catch {
      return { type: "blocked", message: "A ligação interna está malformada." };
    }
  }

  if (value.startsWith("#note/")) {
    try {
      const title = decodeURIComponent(value.slice("#note/".length));
      return title
        ? { type: "note-title", title }
        : { type: "blocked", message: "O link legado não contém um título." };
    } catch {
      return { type: "blocked", message: "O link legado para outra nota está malformado." };
    }
  }

  if (value.startsWith("#")) {
    try {
      const id = decodeURIComponent(value.slice(1));
      return id
        ? { type: "anchor", id }
        : { type: "blocked", message: "A âncora do link está vazia." };
    } catch {
      return { type: "blocked", message: "A âncora do link está malformada." };
    }
  }

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) {
        return { type: "blocked", message: "O endereço externo não é permitido." };
      }
      return { type: "external", url };
    } catch {
      return { type: "blocked", message: "O endereço externo é inválido." };
    }
  }

  return {
    type: "blocked",
    message: "Este tipo de link não é suportado. Use uma ligação de nota ou um endereço HTTP/HTTPS.",
  };
}

export async function dispatchPreviewLinkAction(
  action: PreviewLinkAction,
  handlers: PreviewLinkHandlers,
): Promise<void> {
  switch (action.type) {
    case "note-id":
      handlers.navigateNote({ type: "id", value: action.id });
      return;
    case "note-title":
      handlers.navigateNote({ type: "title", value: action.title });
      return;
    case "anchor":
      if (!handlers.navigateAnchor(action.id)) {
        handlers.reportError("A âncora solicitada não existe nesta nota.");
      }
      return;
    case "external":
      try {
        await handlers.openExternal(action.url);
      } catch (reason) {
        handlers.reportError(`Não foi possível abrir o link externo: ${String(reason)}`);
      }
      return;
    case "blocked":
      handlers.reportError(action.message);
  }
}

export function resolveNoteLinkTarget<T extends LinkableNote>(
  target: NoteLinkTarget,
  notes: readonly T[],
): T | undefined {
  if (target.type === "id") {
    return notes.find((note) => note.id === target.value);
  }
  const title = target.value.trim().toLocaleLowerCase();
  return notes.find((note) => note.title.trim().toLocaleLowerCase() === title);
}
