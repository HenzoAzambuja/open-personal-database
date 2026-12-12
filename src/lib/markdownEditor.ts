export type HeadingLevel = 1 | 2 | 3;

export interface MarkdownEditResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

interface PrefixChange {
  start: number;
  previousLength: number;
  nextLength: number;
}

function clampRange(content: string, start: number, end: number) {
  const safeStart = Math.min(Math.max(start, 0), content.length);
  const safeEnd = Math.min(Math.max(end, safeStart), content.length);
  return { start: safeStart, end: safeEnd };
}

function mapPosition(position: number, changes: readonly PrefixChange[]) {
  let offsetDelta = 0;
  for (const change of changes) {
    if (position < change.start) break;
    if (position <= change.start + change.previousLength) {
      return change.start + offsetDelta + change.nextLength;
    }
    offsetDelta += change.nextLength - change.previousLength;
  }
  return position + offsetDelta;
}

export function getHeadingLevelAtCursor(content: string, cursor: number): HeadingLevel | null {
  const safeCursor = Math.min(Math.max(cursor, 0), content.length);
  const lineStart = content.lastIndexOf("\n", safeCursor - 1) + 1;
  const lineEnd = content.indexOf("\n", safeCursor);
  const line = content.slice(lineStart, lineEnd === -1 ? content.length : lineEnd);
  const match = /^#{1,3}(?=[ \t])/.exec(line);
  return match ? match[0].length as HeadingLevel : null;
}

export function applyHeadingAtRange(
  content: string,
  start: number,
  end: number,
  level: HeadingLevel,
): MarkdownEditResult {
  const range = clampRange(content, start, end);
  const firstLineStart = content.lastIndexOf("\n", range.start - 1) + 1;
  const lastLineEndIndex = range.end > range.start && content[range.end - 1] === "\n"
    ? range.end - 1
    : range.end;
  const lastLineStart = content.lastIndexOf("\n", lastLineEndIndex - 1) + 1;
  const changes: PrefixChange[] = [];
  const lines = content.split("\n");
  let offset = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (offset >= firstLineStart && offset <= lastLineStart) {
      const existingPrefix = /^(?:#{1,6}[ \t]+)?/.exec(line)?.[0] ?? "";
      const nextPrefix = `${"#".repeat(level)} `;
      changes.push({ start: offset, previousLength: existingPrefix.length, nextLength: nextPrefix.length });
      lines[lineIndex] = nextPrefix + line.slice(existingPrefix.length);
    }
    offset += line.length + 1;
  }

  const nextContent = lines.join("\n");
  return {
    content: nextContent,
    selectionStart: mapPosition(range.start, changes),
    selectionEnd: mapPosition(range.end, changes),
  };
}

export function insertMarkdownBlock(
  content: string,
  start: number,
  end: number,
  block: string,
): MarkdownEditResult {
  const range = clampRange(content, start, end);
  const before = content.slice(0, range.start);
  const after = content.slice(range.end);
  const leftSeparator = before.length === 0 || before.endsWith("\n\n")
    ? ""
    : before.endsWith("\n") ? "\n" : "\n\n";
  const rightSeparator = after.length === 0 || after.startsWith("\n\n")
    ? ""
    : after.startsWith("\n") ? "\n" : "\n\n";
  const inserted = leftSeparator + block + rightSeparator;
  const cursor = range.start + leftSeparator.length + block.length;
  return {
    content: before + inserted + after,
    selectionStart: cursor,
    selectionEnd: cursor,
  };
}

export function createTaskListMarkdown(itemCount = 2): string {
  const count = Number.isFinite(itemCount) ? Math.min(Math.max(Math.trunc(itemCount), 1), 20) : 2;
  return Array.from({ length: count }, (_, index) => `- [ ] Tarefa ${index + 1}`).join("\n");
}

export function createMarkdownTable(rowCount: number, columnCount: number): string {
  const rows = Number.isFinite(rowCount) ? Math.min(Math.max(Math.trunc(rowCount), 1), 20) : 2;
  const columns = Number.isFinite(columnCount) ? Math.min(Math.max(Math.trunc(columnCount), 1), 12) : 2;
  const headers = Array.from({ length: columns }, (_, index) => `Coluna ${index + 1}`);
  const separator = Array.from({ length: columns }, () => "---");
  const body = Array.from({ length: rows }, () => Array.from({ length: columns }, () => "Conteúdo"));
  return [
    `| ${headers.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...body.map((cells) => `| ${cells.join(" | ")} |`),
  ].join("\n");
}

function isInsideFencedCode(content: string, position: number) {
  const lines = content.slice(0, position).split("\n");
  let fence: { marker: "`" | "~"; length: number } | null = null;
  for (const line of lines) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match) continue;
    const marker = match[1][0] as "`" | "~";
    if (!fence) {
      if (marker !== "`" || !match[2].includes("`")) {
        fence = { marker, length: match[1].length };
      }
      continue;
    }
    if (marker === fence.marker && match[1].length >= fence.length && !match[2].trim()) {
      fence = null;
    }
  }
  return fence !== null;
}

export function continueTaskListAtCursor(content: string, cursor: number): MarkdownEditResult | null {
  const safeCursor = Math.min(Math.max(cursor, 0), content.length);
  const lineStart = content.lastIndexOf("\n", safeCursor - 1) + 1;
  const lineEndIndex = content.indexOf("\n", safeCursor);
  const lineEnd = lineEndIndex === -1 ? content.length : lineEndIndex;
  if (safeCursor !== lineEnd || isInsideFencedCode(content, lineStart)) return null;

  const line = content.slice(lineStart, lineEnd);
  const task = /^([ \t]*)([-*+])([ \t]+)\[([ xX])\]([ \t]+)(.*)$/.exec(line);
  if (!task || !task[6].trim()) return null;
  const continuation = `\n${task[1]}${task[2]}${task[3]}[ ] `;
  const nextContent = content.slice(0, safeCursor) + continuation + content.slice(safeCursor);
  const nextCursor = safeCursor + continuation.length;
  return { content: nextContent, selectionStart: nextCursor, selectionEnd: nextCursor };
}

export function toggleTaskAtIndex(content: string, taskIndex: number, checked: boolean): string | null {
  if (!Number.isInteger(taskIndex) || taskIndex < 0) return null;
  let taskNumber = 0;
  let offset = 0;
  let inFence: { marker: "`" | "~"; length: number } | null = null;
  const lines = content.split("\n");

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      const marker = fence[1][0] as "`" | "~";
      if (!inFence) {
        if (marker !== "`" || !fence[2].includes("`")) inFence = { marker, length: fence[1].length };
      } else if (marker === inFence.marker && fence[1].length >= inFence.length && !fence[2].trim()) {
        inFence = null;
      }
    } else if (!inFence) {
      const task = /^([ \t]*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+)\[([ xX])\]([ \t]+)(?=\S)/.exec(line);
      if (task) {
        if (taskNumber === taskIndex) {
          const isChecked = task[2].toLowerCase() === "x";
          if (isChecked === checked) return content;
          const checkboxOffset = offset + task[1].length;
          return content.slice(0, checkboxOffset) + (checked ? "[x]" : "[ ]") + content.slice(checkboxOffset + 3);
        }
        taskNumber += 1;
      }
    }
    offset += line.length + 1;
  }
  return null;
}
