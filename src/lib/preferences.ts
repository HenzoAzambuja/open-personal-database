import type {
  EditorFocusBehavior,
  EditorPreferences,
  EditorThemePreference,
  EditorViewMode,
  ResolvedTheme,
  ShortcutPreferences,
  ThemePreference,
  UserPreferences,
} from "../types/preferences";
import { areShortcutsConflicting, isValidShortcut } from "./shortcuts";

export const PREFERENCES_STORAGE_KEY = "opd.preferences.v1";

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: "system",
  shortcuts: {
    focusSearch: "mod+k",
    saveNote: "mod+s",
  },
  editor: {
    fontSize: 12,
    lineHeight: 1.8,
    readingWidth: 760,
    theme: "auto",
    defaultViewMode: "edit",
    wordWrap: true,
    showTableOfContents: true,
    showStatistics: true,
    focusBehavior: "none",
  },
};

const themes: readonly ThemePreference[] = ["light", "dark", "system"];
const editorThemes: readonly EditorThemePreference[] = ["auto", "light", "dark"];
const viewModes: readonly EditorViewMode[] = ["edit", "preview", "split"];
const focusBehaviors: readonly EditorFocusBehavior[] = ["none", "title", "content"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? (value as T) : fallback;
}

function boundedNumber(value: unknown, minimum: number, maximum: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, value));
}

function normalizeShortcuts(value: unknown): ShortcutPreferences {
  const source = isRecord(value) ? value : {};
  const focusSearch = typeof source.focusSearch === "string" && isValidShortcut(source.focusSearch)
    ? source.focusSearch
    : DEFAULT_PREFERENCES.shortcuts.focusSearch;
  const saveNote = typeof source.saveNote === "string" && isValidShortcut(source.saveNote)
    ? source.saveNote
    : DEFAULT_PREFERENCES.shortcuts.saveNote;

  if (areShortcutsConflicting(focusSearch, saveNote)) return { ...DEFAULT_PREFERENCES.shortcuts };
  return { focusSearch, saveNote };
}

function normalizeEditor(value: unknown): EditorPreferences {
  const source = isRecord(value) ? value : {};
  return {
    fontSize: boundedNumber(source.fontSize, 10, 24, DEFAULT_PREFERENCES.editor.fontSize),
    lineHeight: boundedNumber(source.lineHeight, 1.2, 2.4, DEFAULT_PREFERENCES.editor.lineHeight),
    readingWidth: boundedNumber(source.readingWidth, 480, 1200, DEFAULT_PREFERENCES.editor.readingWidth),
    theme: enumValue(source.theme, editorThemes, DEFAULT_PREFERENCES.editor.theme),
    defaultViewMode: enumValue(source.defaultViewMode, viewModes, DEFAULT_PREFERENCES.editor.defaultViewMode),
    wordWrap: typeof source.wordWrap === "boolean" ? source.wordWrap : DEFAULT_PREFERENCES.editor.wordWrap,
    showTableOfContents: typeof source.showTableOfContents === "boolean"
      ? source.showTableOfContents
      : DEFAULT_PREFERENCES.editor.showTableOfContents,
    showStatistics: typeof source.showStatistics === "boolean"
      ? source.showStatistics
      : DEFAULT_PREFERENCES.editor.showStatistics,
    focusBehavior: enumValue(source.focusBehavior, focusBehaviors, DEFAULT_PREFERENCES.editor.focusBehavior),
  };
}

export function normalizePreferences(value: unknown): UserPreferences {
  const source = isRecord(value) ? value : {};
  return {
    theme: enumValue(source.theme, themes, DEFAULT_PREFERENCES.theme),
    shortcuts: normalizeShortcuts(source.shortcuts),
    editor: normalizeEditor(source.editor),
  };
}

export function parsePreferences(value: string | null): UserPreferences {
  if (value === null) return { ...DEFAULT_PREFERENCES, shortcuts: { ...DEFAULT_PREFERENCES.shortcuts }, editor: { ...DEFAULT_PREFERENCES.editor } };
  try {
    return normalizePreferences(JSON.parse(value) as unknown);
  } catch {
    return normalizePreferences(null);
  }
}

export function resolveTheme(theme: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (theme === "system") return systemPrefersDark ? "dark" : "light";
  return theme;
}
