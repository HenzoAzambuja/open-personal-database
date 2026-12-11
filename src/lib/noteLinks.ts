export type NoteLinkTarget =
  | { type: "id"; value: string }
  | { type: "title"; value: string };

export interface LinkableNote {
  id: string;
  title: string;
}

export interface NoteLinkResolution {
  target_key: string;
  occurrence: number;
  target_id: string | null;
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

export function normalizeNoteTitle(title: string): string {
  return title.trim().toLowerCase();
}

export function findNoteTitleMatches<T extends LinkableNote>(
  title: string,
  notes: readonly T[],
): T[] {
  const normalizedTitle = normalizeNoteTitle(title);
  if (!normalizedTitle) return [];
  return notes.filter((note) => normalizeNoteTitle(note.title) === normalizedTitle);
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

export function renderResolvedWikiLinkTarget(
  target: string,
  notes: readonly LinkableNote[],
  resolvedTargetId?: string | null,
): string {
  const stableLink = /^note:([0-9a-f-]{36})$/i.exec(target.trim());
  if (stableLink && uuidPattern.test(stableLink[1])) {
    return renderWikiLinkTarget(target, notes);
  }
  const title = target.trim();
  if (!title) return target;
  const matches = findNoteTitleMatches(title, notes);
  const linkedNote = resolvedTargetId
    ? notes.find((item) => item.id === resolvedTargetId)
    : resolvedTargetId === undefined && matches.length === 1
      ? matches[0]
      : undefined;
  if (linkedNote) {
    return "[" + escapeMarkdownLabel(linkedNote.title) + "](#note-id/" + encodeURIComponent(linkedNote.id) + ")";
  }
  return "[" + escapeMarkdownLabel(title) + "](#note/" + encodeURIComponent(title) + ")";
}

export function renderWikiLinks(
  content: string,
  notes: readonly LinkableNote[],
  resolutions: readonly NoteLinkResolution[] = [],
): string {
  const counts = new Map<string, number>();
  const resolvedTargets = new Map<string, string | null>(
    resolutions.map(({ target_key, occurrence, target_id }) => [
      normalizeNoteTitle(target_key) + "\u0000" + occurrence,
      target_id,
    ]),
  );

  return content.replace(/\[\[([^\]]*)\]\]/g, (match, rawTarget: string) => {
    const target = rawTarget.trim();
    if (!target) return match;
    const stableLink = /^note:([0-9a-f-]{36})$/i.exec(target);
    if (stableLink && uuidPattern.test(stableLink[1])) {
      return renderResolvedWikiLinkTarget(target, notes);
    }
    const key = normalizeNoteTitle(target);
    const occurrence = counts.get(key) ?? 0;
    counts.set(key, occurrence + 1);
    const resolutionKey = key + "\u0000" + occurrence;
    return renderResolvedWikiLinkTarget(
      target,
      notes,
      resolvedTargets.has(resolutionKey) ? resolvedTargets.get(resolutionKey) : undefined,
    );
  });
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
  const matches = findNoteTitleMatches(target.value, notes);
  return matches.length === 1 ? matches[0] : undefined;
}
