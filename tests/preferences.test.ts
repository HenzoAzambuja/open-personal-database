import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, normalizePreferences, parsePreferences, PREFERENCES_STORAGE_KEY } from "../src/lib/preferences";
import { areShortcutsConflicting, isValidShortcut, matchesShortcut } from "../src/lib/shortcuts";
import { createPreferencesStore } from "../src/services/preferencesService";

describe("preferences", () => {
  beforeEach(() => localStorage.clear());

  it("loads safe defaults for missing or invalid persisted data", () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences("{invalid json")).toEqual(DEFAULT_PREFERENCES);
  });

  it("validates persisted values and resets invalid shortcut conflicts", () => {
    const preferences = normalizePreferences({
      theme: "ultraviolet",
      shortcuts: { focusSearch: "mod+x", saveNote: "ctrl+x" },
      editor: { fontSize: 80, lineHeight: 0.1, readingWidth: 2200, wordWrap: false },
    });
    expect(preferences.theme).toBe(DEFAULT_PREFERENCES.theme);
    expect(preferences.shortcuts).toEqual(DEFAULT_PREFERENCES.shortcuts);
    expect(preferences.editor.fontSize).toBe(24);
    expect(preferences.editor.lineHeight).toBe(1.2);
    expect(preferences.editor.readingWidth).toBe(1200);
    expect(preferences.editor.wordWrap).toBe(false);
  });

  it("persists changes and restores defaults in a new store instance", () => {
    const firstSession = createPreferencesStore(window.localStorage);
    firstSession.save({ ...DEFAULT_PREFERENCES, theme: "dark" });
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toContain('"theme":"dark"');

    const nextSession = createPreferencesStore(window.localStorage);
    expect(nextSession.getSnapshot().theme).toBe("dark");
    nextSession.reset();
    expect(createPreferencesStore(window.localStorage).getSnapshot()).toEqual(DEFAULT_PREFERENCES);
  });

  it("rejects reserved and modifier-only combinations and detects cross-platform conflicts", () => {
    expect(isValidShortcut("mod+k")).toBe(true);
    expect(isValidShortcut("mod+l")).toBe(false);
    expect(isValidShortcut("ctrl+alt+delete")).toBe(false);
    expect(isValidShortcut("shift")).toBe(false);
    expect(areShortcutsConflicting("mod+x", "ctrl+x")).toBe(true);
    expect(areShortcutsConflicting("ctrl+alt+x", "ctrl+shift+x")).toBe(false);
  });

  it("matches primary modifiers on Windows and macOS without accepting extra modifiers", () => {
    const makeEvent = (values: Partial<KeyboardEvent>) => ({
      key: "k",
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      getModifierState: () => false,
      ...values,
    });
    expect(matchesShortcut(makeEvent({ ctrlKey: true }) as KeyboardEvent, "mod+k", false)).toBe(true);
    expect(matchesShortcut(makeEvent({ metaKey: true }) as KeyboardEvent, "mod+k", true)).toBe(true);
    expect(matchesShortcut(makeEvent({ ctrlKey: true, altKey: true }) as KeyboardEvent, "mod+k", false)).toBe(false);
    expect(matchesShortcut(makeEvent({ key: " ", ctrlKey: true }) as KeyboardEvent, "mod+space", false)).toBe(true);
  });
});
