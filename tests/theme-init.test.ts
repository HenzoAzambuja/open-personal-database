import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../src/lib/preferences";

let mediaDark = false;

function stubMatchMedia() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: mediaDark,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

beforeEach(() => {
  localStorage.clear();
  mediaDark = false;
  stubMatchMedia();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.dataset.theme = "";
  document.documentElement.style.colorScheme = "";
});

describe("themeInit", () => {
  it("initializes the theme on module load, before any explicit call", async () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: "dark" }));

    await import("../src/lib/themeInit");

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("uses the saved light theme even when the system prefers dark", async () => {
    const { initializeTheme } = await import("../src/lib/themeInit");
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: "light" }));
    mediaDark = true;

    initializeTheme();

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("falls back to the system preference when nothing is saved", async () => {
    const { initializeTheme } = await import("../src/lib/themeInit");

    mediaDark = true;
    initializeTheme();
    expect(document.documentElement.dataset.theme).toBe("dark");

    mediaDark = false;
    initializeTheme();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("falls back to the system preference for the system theme and invalid values", async () => {
    const { initializeTheme } = await import("../src/lib/themeInit");

    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: "system" }));
    mediaDark = true;
    initializeTheme();
    expect(document.documentElement.dataset.theme).toBe("dark");

    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: "neon" }));
    mediaDark = false;
    initializeTheme();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("warns and falls back when the stored value cannot be parsed", async () => {
    const { initializeTheme } = await import("../src/lib/themeInit");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    localStorage.setItem(PREFERENCES_STORAGE_KEY, "{invalid");
    mediaDark = true;

    initializeTheme();

    expect(warn).toHaveBeenCalledWith(
      "Could not read saved theme; using the system preference.",
      expect.anything(),
    );
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
