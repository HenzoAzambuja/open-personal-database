import { DEFAULT_PREFERENCES, normalizePreferences, parsePreferences, PREFERENCES_STORAGE_KEY } from "../lib/preferences";
import type { UserPreferences } from "../types/preferences";

export interface PreferencesStore {
  getSnapshot: () => UserPreferences;
  subscribe: (listener: () => void) => () => void;
  save: (preferences: UserPreferences) => UserPreferences;
  reset: () => UserPreferences;
}

export function createPreferencesStore(storage: Pick<Storage, "getItem" | "setItem">): PreferencesStore {
  let snapshot = parsePreferences(null);
  try {
    snapshot = parsePreferences(storage.getItem(PREFERENCES_STORAGE_KEY));
  } catch (reason) {
    console.warn("Could not load local preferences; defaults will be used.", reason);
  }
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    save: (preferences) => {
      const validated = normalizePreferences(preferences);
      storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(validated));
      snapshot = validated;
      listeners.forEach((listener) => listener());
      return validated;
    },
    reset: () => {
      const defaults = normalizePreferences(DEFAULT_PREFERENCES);
      storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(defaults));
      snapshot = defaults;
      listeners.forEach((listener) => listener());
      return defaults;
    },
  };
}

export const preferencesStore = createPreferencesStore({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
});
