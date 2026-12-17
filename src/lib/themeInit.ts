import { PREFERENCES_STORAGE_KEY, parsePreferences, resolveTheme } from "./preferences";

export function initializeTheme(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (raw !== null) JSON.parse(raw);
  } catch (error) {
    console.warn("Could not read saved theme; using the system preference.", error);
    raw = null;
  }
  const preferences = parsePreferences(raw);
  const theme = resolveTheme(
    preferences.theme,
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

initializeTheme();
