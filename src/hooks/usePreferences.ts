import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { resolveTheme } from "../lib/preferences";
import { preferencesStore } from "../services/preferencesService";
import type { UserPreferences } from "../types/preferences";

export function usePreferences(): {
  preferences: UserPreferences;
  resolvedTheme: "light" | "dark";
  savePreferences: (preferences: UserPreferences) => void;
  resetPreferences: () => void;
} {
  const preferences = useSyncExternalStore(
    preferencesStore.subscribe,
    preferencesStore.getSnapshot,
    preferencesStore.getSnapshot,
  );
  const savePreferences = useCallback((next: UserPreferences) => {
    preferencesStore.save(next);
  }, []);
  const resetPreferences = useCallback(() => {
    preferencesStore.reset();
  }, []);
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemPrefersDark(media.matches);
    const listener = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  const resolvedTheme = resolveTheme(preferences.theme, systemPrefersDark);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
    const backgroundColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-background")
      .trim();
    if (backgroundColor) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", backgroundColor);
    }
  }, [resolvedTheme]);

  return { preferences, resolvedTheme, savePreferences, resetPreferences };
}
