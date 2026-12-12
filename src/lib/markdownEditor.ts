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

export function createToggleMarkdown(): string {
  return ":::toggle Título\n\nConteúdo\n:::";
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
  const markers = findTaskMarkers(content);
  const marker = markers[taskIndex];
  if (!marker) return null;
  if (marker.checked === checked) return content;
  return content.slice(0, marker.offset) + (checked ? "[x]" : "[ ]") + content.slice(marker.offset + 3);
}

interface TaskMarker {
  offset: number;
  checked: boolean;
}

interface MarkdownCell {
  start: number;
  end: number;
}

function findTaskMarkers(content: string): TaskMarker[] {
  const markers: TaskMarker[] = [];
  const lines = content.split("\n");
  const lineOffsets: number[] = [];
  let nextOffset = 0;
  for (const line of lines) {
    lineOffsets.push(nextOffset);
    nextOffset += line.length + 1;
  }

  let inFence: { marker: "`" | "~"; length: number } | null = null;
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
      continue;
    }
    if (inFence) continue;

    if (line.includes("|") && index + 1 < lines.length && isTableSeparatorLine(lines[index + 1])) {
      markers.push(...findTableTaskMarkers(line, lineOffsets[index]));
      index += 2;
      while (index < lines.length && isTableDataLine(lines[index])) {
        markers.push(...findTableTaskMarkers(lines[index], lineOffsets[index]));
        index += 1;
      }
      index -= 1;
      continue;
    }

    if (!inFence) {
      const task = /^([ \t]*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+)\[([ xX])\]([ \t]+)(?=\S)/.exec(line);
      if (task) {
        markers.push({ offset: lineOffsets[index] + task[1].length, checked: task[2].toLowerCase() === "x" });
      }
    }
  }
  return markers;
}

function isTableSeparatorLine(line: string): boolean {
  const cells = splitMarkdownCells(line);
  return cells.length > 0 && cells.every(({ start, end }) => /^:?-{3,}:?$/.test(line.slice(start, end).trim()));
}

function isTableDataLine(line: string): boolean {
  return line.includes("|") && splitMarkdownCells(line).length > 0;
}

function splitMarkdownCells(line: string): MarkdownCell[] {
  const separators: number[] = [];
  let codeFenceLength = 0;
  let backslashCount = 0;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === "\\") {
      backslashCount += 1;
      continue;
    }
    const escaped = backslashCount % 2 === 1;
    backslashCount = 0;

    if (character === "`" && !escaped) {
      let runLength = 1;
      while (line[index + runLength] === "`") runLength += 1;
      if (!codeFenceLength) codeFenceLength = runLength;
      else if (codeFenceLength === runLength) codeFenceLength = 0;
      index += runLength - 1;
      continue;
    }
    if (character === "|" && !escaped && !codeFenceLength) separators.push(index);
  }

  if (separators.length < 1) return [];
  const cells: MarkdownCell[] = [];
  let start = separators[0] === 0 ? 1 : 0;
  for (const separator of separators) {
    if (separator > start) cells.push({ start, end: separator });
    start = separator + 1;
  }
  if (start < line.length) cells.push({ start, end: line.length });
  return cells;
}

function findTableTaskMarkers(line: string, lineOffset: number): TaskMarker[] {
  const markers: TaskMarker[] = [];
  for (const cell of splitMarkdownCells(line)) {
    const value = line.slice(cell.start, cell.end);
    for (const segment of splitTableCellSegments(value)) {
      const task = /^[ \t]*(?:[-*+][ \t]+)?\[([ xX])\][ \t]+/.exec(segment.value);
      if (!task) continue;
      const markerOffset = task[0].indexOf("[");
      markers.push({
        offset: lineOffset + cell.start + segment.start + markerOffset,
        checked: task[1].toLowerCase() === "x",
      });
    }
  }
  return markers;
}

function splitTableCellSegments(value: string): Array<{ start: number; value: string }> {
  const segments: Array<{ start: number; value: string }> = [];
  let segmentStart = 0;
  let inlineCodeLength = 0;
  let backslashCount = 0;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === "\\") {
      backslashCount += 1;
      continue;
    }
    const escaped = backslashCount % 2 === 1;
    backslashCount = 0;

    if (character === "`" && !escaped) {
      let runLength = 1;
      while (value[index + runLength] === "`") runLength += 1;
      if (!inlineCodeLength) inlineCodeLength = runLength;
      else if (inlineCodeLength === runLength) inlineCodeLength = 0;
      index += runLength - 1;
      continue;
    }

    if (character === "<" && !inlineCodeLength) {
      const breakTag = /^<br\s*\/?>/i.exec(value.slice(index));
      if (breakTag) {
        segments.push({ start: segmentStart, value: value.slice(segmentStart, index) });
        index += breakTag[0].length - 1;
        segmentStart = index + 1;
      }
    }
  }

  segments.push({ start: segmentStart, value: value.slice(segmentStart) });
  return segments;
}
