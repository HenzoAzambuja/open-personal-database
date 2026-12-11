export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = Exclude<ThemePreference, "system">;
export type EditorViewMode = "edit" | "preview" | "split";
export type EditorThemePreference = "auto" | "light" | "dark";
export type EditorFocusBehavior = "none" | "title" | "content";

export type ShortcutActionId = "focusSearch" | "saveNote";

export interface ShortcutPreferences {
  focusSearch: string;
  saveNote: string;
}

export interface EditorPreferences {
  fontSize: number;
  lineHeight: number;
  readingWidth: number;
  theme: EditorThemePreference;
  defaultViewMode: EditorViewMode;
  wordWrap: boolean;
  showTableOfContents: boolean;
  showStatistics: boolean;
  focusBehavior: EditorFocusBehavior;
}

export interface UserPreferences {
  theme: ThemePreference;
  shortcuts: ShortcutPreferences;
  editor: EditorPreferences;
}

export interface StorageBackupSummary {
  directoryPath: string;
  count: number;
  sizeBytes: number;
}

export interface StorageInfo {
  dataDirectory: string;
  databasePath: string;
  attachmentDirectory: string;
  databaseSizeBytes: number;
  attachmentSizeBytes: number;
  attachmentCount: number;
  attachmentRecordCount: number;
  totalSizeBytes: number;
  backups: StorageBackupSummary;
  warnings: string[];
}
