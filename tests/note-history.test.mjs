import assert from "node:assert/strict";
import test from "node:test";
import {
  appendNoteNavigation,
  emptyNoteHistory,
  moveNoteHistory,
  removeNoteFromHistory,
} from "../src/lib/noteHistory.ts";

test("records note visits without consecutive duplicates", () => {
  let history = emptyNoteHistory;
  history = appendNoteNavigation(history, "java");
  history = appendNoteNavigation(history, "java");
  history = appendNoteNavigation(history, "spring");
  assert.deepEqual(history, { ids: ["java", "spring"], index: 1 });
});

test("back and forward move within history without adding visits", () => {
  const history = { ids: ["java", "spring", "poo"], index: 2 };
  assert.deepEqual(moveNoteHistory(history, -1), { id: "spring", index: 1 });
  assert.deepEqual(moveNoteHistory({ ...history, index: 1 }, 1), { id: "poo", index: 2 });
  assert.deepEqual(moveNoteHistory(history, 1), null);
  assert.deepEqual(history, { ids: ["java", "spring", "poo"], index: 2 });
});

test("a new visit after going back discards the forward branch", () => {
  const history = { ids: ["java", "spring", "poo"], index: 1 };
  assert.deepEqual(appendNoteNavigation(history, "sqlite"), {
    ids: ["java", "spring", "sqlite"],
    index: 2,
  });
});

test("deleting the selected note selects the nearest retained visit", () => {
  const result = removeNoteFromHistory(
    { ids: ["java", "spring", "poo"], index: 2 },
    "poo",
  );
  assert.deepEqual(result, {
    history: { ids: ["java", "spring"], index: 1 },
    selectedId: "spring",
  });
});

test("deleting a non-selected note preserves the current visit", () => {
  const result = removeNoteFromHistory(
    { ids: ["java", "spring", "poo"], index: 2 },
    "spring",
  );
  assert.deepEqual(result, {
    history: { ids: ["java", "poo"], index: 1 },
    selectedId: "poo",
  });
});

test("deleting a note before the current visit shifts the index without changing selection", () => {
  const result = removeNoteFromHistory(
    { ids: ["java", "spring", "poo"], index: 2 },
    "java",
  );
  assert.deepEqual(result, {
    history: { ids: ["spring", "poo"], index: 1 },
    selectedId: "poo",
  });
});

test("deleting a note absent from history keeps it unchanged", () => {
  const result = removeNoteFromHistory({ ids: ["java"], index: 0 }, "missing");
  assert.deepEqual(result, {
    history: { ids: ["java"], index: 0 },
    selectedId: "java",
  });
});
