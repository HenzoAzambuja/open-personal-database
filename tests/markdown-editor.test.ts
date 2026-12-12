import { describe, expect, it } from "vitest";
import { marked } from "marked";
import {
  applyHeadingAtRange,
  continueTaskListAtCursor,
  createMarkdownTable,
  createTaskListMarkdown,
  createToggleMarkdown,
  getHeadingLevelAtCursor,
  insertMarkdownBlock,
  toggleTaskAtIndex,
} from "../src/lib/markdownEditor";

describe("Markdown editor transformations", () => {
  it("applies and changes H1, H2, and H3 on the selected lines", () => {
    const first = applyHeadingAtRange("Título\nSeção", 0, 13, 1);
    expect(first.content).toBe("# Título\n# Seção");
    const second = applyHeadingAtRange(first.content, 0, 8, 2);
    expect(second.content).toBe("## Título\n# Seção");
    const third = applyHeadingAtRange(second.content, 3, 9, 3);
    expect(third.content).toBe("### Título\n# Seção");
    expect(getHeadingLevelAtCursor(third.content, 4)).toBe(3);
    expect(getHeadingLevelAtCursor("#tag", 2)).toBeNull();

    const selectedPrefixes = applyHeadingAtRange("a\n# b", 0, 4, 1);
    expect(selectedPrefixes.content).toBe("# a\n# b");
    expect(selectedPrefixes.selectionEnd).toBe(6);
  });

  it("inserts multiple GFM checklist items and continues at the caret", () => {
    const checklist = createTaskListMarkdown();
    expect(checklist).toBe("- [ ] Tarefa 1\n- [ ] Tarefa 2");
    const continued = continueTaskListAtCursor(checklist, checklist.length);
    expect(continued?.content).toBe(`${checklist}\n- [ ] `);
    expect(continueTaskListAtCursor("```md\n- [ ] example\n```", 20)).toBeNull();

    const html = marked.parse(checklist, { async: false, gfm: true });
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(toggleTaskAtIndex(checklist, 1, true)).toBe("- [ ] Tarefa 1\n- [x] Tarefa 2");
  });

  it("creates toggle blocks and updates only the indexed checklist marker in GFM tables", () => {
    expect(createToggleMarkdown()).toBe(":::toggle Título\n\nConteúdo\n:::");
    const content = [
      "- [ ] Outside",
      "",
      "| A | B |",
      "| --- | --- |",
      "| - [ ] First<br>- [x] Second | [ ] Third |",
      "| [ ] Fourth | - [ ] Fifth |",
    ].join("\n");

    expect(toggleTaskAtIndex(content, 2, false)).toBe(content.replace("[x] Second", "[ ] Second"));
    expect(toggleTaskAtIndex(content, 4, true)).toBe(content.replace("[ ] Fourth", "[x] Fourth"));
    expect(toggleTaskAtIndex(content, 6, true)).toBeNull();
  });

  it("inserts tables with selected dimensions and limits invalid sizes", () => {
    expect(createMarkdownTable(2, 3)).toBe([
      "| Coluna 1 | Coluna 2 | Coluna 3 |",
      "| --- | --- | --- |",
      "| Conteúdo | Conteúdo | Conteúdo |",
      "| Conteúdo | Conteúdo | Conteúdo |",
    ].join("\n"));
    expect(createMarkdownTable(Number.NaN, Number.NaN).split("\n")).toHaveLength(4);
    const html = marked.parse(createMarkdownTable(1, 2), { async: false, gfm: true });
    expect(html).toContain("<table>");
  });

  it("inserts horizontal rules as block content and preserves neighboring paragraphs", () => {
    const insertion = insertMarkdownBlock("AntesDepois", 5, 5, "---");
    expect(insertion.content).toBe("Antes\n\n---\n\nDepois");
    expect(marked.parse(insertion.content, { async: false, gfm: true })).toContain("<hr>");
  });

  it("does not toggle task-like source inside fenced code or nonexistent indexes", () => {
    const content = "```md\n- [ ] code\n```\n\n- [ ] task";
    expect(toggleTaskAtIndex(content, 0, true)).toBe(content.replace("[ ] task", "[x] task"));
    expect(toggleTaskAtIndex(content, 1, true)).toBeNull();
  });
});
