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
