import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyPreviewHref,
  createStableNoteLink,
  dispatchPreviewLinkAction,
  findNoteTitleMatches,
  insertNoteLinkAtRange,
  renderWikiLinkTarget,
  renderWikiLinks,
  resolveNoteLinkTarget,
} from "../src/lib/noteLinks.ts";

const originalId = "2eb8ca5c-836a-4a56-b7db-88ca6a73313a";
const renamedNote = { id: originalId, title: "Renamed destination" };

test("creates and renders an ID-backed note link with the current title", () => {
  assert.equal(createStableNoteLink(originalId), `[[note:${originalId}]]`);
  assert.equal(
    renderWikiLinkTarget(`note:${originalId}`, [renamedNote]),
    `[Renamed destination](#note-id/${originalId})`,
  );
});

test("inserts a stable link at the selected cursor range", () => {
  const result = insertNoteLinkAtRange("Before selected after", originalId, 7, 15);
  const link = createStableNoteLink(originalId);
  assert.equal(result.content, `Before ${link} after`);
  assert.equal(result.cursor, 7 + link.length);
});

test("resolves stable links after a rename and reports deleted destinations as missing", () => {
  assert.equal(
    resolveNoteLinkTarget({ type: "id", value: originalId }, [renamedNote]),
    renamedNote,
  );
  assert.equal(resolveNoteLinkTarget({ type: "id", value: originalId }, []), undefined);
  assert.match(renderWikiLinkTarget(`note:${originalId}`, []), /Nota não encontrada/);
});

test("keeps legacy title links resolvable", () => {
  assert.equal(
    renderWikiLinkTarget("Old title", [renamedNote]),
    "[Old title](#note/Old%20title)",
  );
  assert.equal(
    resolveNoteLinkTarget({ type: "title", value: "  OLD TITLE " }, [{ id: "legacy-id", title: "Old title" }])?.id,
    "legacy-id",
  );
});

test("renders title links as UUID destinations without changing source Markdown", () => {
  const markdown = "Estudo [[  CoraçÃO SQL ]] e [[Python Avançado]].";
  const notes = [
    { id: originalId, title: "Coração SQL" },
    { id: "56fa1443-0e93-4b3d-92ee-f926eb074a90", title: "Python Avançado" },
  ];

  const rendered = renderWikiLinks(markdown, notes);
  assert.equal(markdown, "Estudo [[  CoraçÃO SQL ]] e [[Python Avançado]].");
  assert.match(rendered, /#note-id\/2eb8ca5c-836a-4a56-b7db-88ca6a73313a/);
  assert.match(rendered, /#note-id\/56fa1443-0e93-4b3d-92ee-f926eb074a90/);
  assert.match(rendered, /\[Coração SQL\]/);
  assert.doesNotMatch(rendered, /\[\[note:/);
});

test("marks missing, empty, and duplicate title references without selecting arbitrarily", () => {
  const duplicateNotes = [
    { id: originalId, title: "Árvore B" },
    { id: "56fa1443-0e93-4b3d-92ee-f926eb074a90", title: "Árvore B" },
  ];
  const rendered = renderWikiLinks("[[Inexistente]] [[ ÁRVORE B ]] [[   ]]", duplicateNotes);

  assert.match(rendered, /\[Inexistente\]\(#note\/Inexistente\)/);
  assert.match(rendered, /\[ÁRVORE B\]\(#note\/%C3%81RVORE%20B\)/);
  assert.match(rendered, /\[\s+\]\]/);
  assert.equal(findNoteTitleMatches(" árvore b ", duplicateNotes).length, 2);
  assert.equal(resolveNoteLinkTarget({ type: "title", value: "Árvore B" }, duplicateNotes), undefined);
  assert.equal(findNoteTitleMatches("   ", duplicateNotes).length, 0);
});

test("keeps a title reference attached to its UUID after rename and leaves deleted targets unresolved", () => {
  const source = "[[Original]]";
  const renamed = [{ id: originalId, title: "Novo título" }];
  const resolved = renderWikiLinks(source, renamed, [
    { target_key: "original", occurrence: 0, target_id: originalId },
  ]);
  assert.equal(resolved, "[Novo título](#note-id/" + originalId + ")");
  assert.equal(source, "[[Original]]");

  const replacement = [{ id: "56fa1443-0e93-4b3d-92ee-f926eb074a90", title: "Original" }];
  const deleted = renderWikiLinks(source, replacement, [
    { target_key: "original", occurrence: 0, target_id: null },
  ]);
  assert.equal(deleted, "[Original](#note/Original)");
});

test("allows only valid HTTP and HTTPS external URLs", () => {
  for (const href of ["https://example.com/path", "http://example.com/path"]) {
    const action = classifyPreviewHref(href);
    assert.equal(action.type, "external");
    if (action.type === "external") assert.equal(action.url.protocol, new URL(href).protocol);
  }
  assert.equal(classifyPreviewHref("https://user:pass@example.com").type, "blocked");
  assert.equal(classifyPreviewHref("https://").type, "blocked");
});

test("keeps legacy note links and local anchors internal", () => {
  assert.deepEqual(classifyPreviewHref(`#note-id/${originalId}`), { type: "note-id", id: originalId });
  assert.deepEqual(classifyPreviewHref("#note/Old%20title"), { type: "note-title", title: "Old title" });
  assert.deepEqual(classifyPreviewHref("#section"), { type: "anchor", id: "section" });
});

test("blocks protocol-less, relative, malformed, and unknown-protocol links", () => {
  for (const href of ["example.com", "../notes/file", "/path", "//example.com", "mailto:a@example.com", "javascript:alert(1)", "file:///C:/secret", "ftp://example.com", "custom:target"]) {
    assert.equal(classifyPreviewHref(href).type, "blocked", href);
  }
  assert.equal(classifyPreviewHref(null).type, "blocked");
  assert.equal(classifyPreviewHref("#note-id/not-a-uuid").type, "blocked");
  assert.equal(classifyPreviewHref("#note/%E0%A4%A").type, "blocked");
});

test("dispatches internal links in-app and sends only validated external URLs to the opener", async () => {
  const calls = [];
  const handlers = {
    navigateNote: (target) => calls.push(["note", target]),
    navigateAnchor: (id) => {
      calls.push(["anchor", id]);
      return true;
    },
    openExternal: async (url) => calls.push(["external", url.href]),
    reportError: (message) => calls.push(["error", message]),
  };

  await dispatchPreviewLinkAction(classifyPreviewHref(`#note-id/${originalId}`), handlers);
  await dispatchPreviewLinkAction(classifyPreviewHref("https://example.com"), handlers);
  await dispatchPreviewLinkAction(classifyPreviewHref("javascript:alert(1)"), handlers);

  assert.deepEqual(calls, [
    ["note", { type: "id", value: originalId }],
    ["external", "https://example.com/"],
    ["error", "Este tipo de link não é suportado. Use uma ligação de nota ou um endereço HTTP/HTTPS."],
  ]);
});
