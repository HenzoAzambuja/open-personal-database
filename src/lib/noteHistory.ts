export interface NoteHistory {
  ids: string[];
  index: number;
}

export const emptyNoteHistory: NoteHistory = { ids: [], index: -1 };

export function appendNoteNavigation(history: NoteHistory, id: string): NoteHistory {
  const ids = history.ids.slice(0, history.index + 1);
  if (ids[ids.length - 1] === id) return history;
  ids.push(id);
  return { ids, index: ids.length - 1 };
}

export function moveNoteHistory(
  history: NoteHistory,
  offset: -1 | 1,
): { id: string; index: number } | null {
  const index = history.index + offset;
  const id = history.ids[index];
  return id ? { id, index } : null;
}

export function removeNoteFromHistory(
  history: NoteHistory,
  id: string,
): { history: NoteHistory; selectedId: string | null } {
  const ids = history.ids.filter((entry) => entry !== id);
  const retainedBeforeCurrent = history.ids
    .slice(0, history.index + 1)
    .filter((entry) => entry !== id).length;
  const index = retainedBeforeCurrent - 1;
  const nextHistory = { ids, index };
  return { history: nextHistory, selectedId: ids[index] ?? null };
}
