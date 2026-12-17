import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRestoreFlow } from "../src/hooks/useRestoreFlow";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("useRestoreFlow", () => {
  it("refreshes recent notes exactly once after the reloads and finishes with onRestored", async () => {
    const calls: string[] = [];
    const options = {
      resetNotesAfterRestore: vi.fn(async () => {
        calls.push("notes");
      }),
      reloadFolders: vi.fn(async () => {
        calls.push("folders");
      }),
      reloadProjects: vi.fn(async () => {
        calls.push("projects");
      }),
      reloadTags: vi.fn(async () => {
        calls.push("tags");
      }),
      reloadTemplates: vi.fn(async () => {
        calls.push("templates");
      }),
      refreshRecentNotes: vi.fn(async () => {
        calls.push("recent");
      }),
      refreshDashboard: vi.fn(async () => {
        calls.push("dashboard");
      }),
      onRestored: vi.fn(() => {
        calls.push("restored");
      }),
    };
    const { result } = renderHook(() => useRestoreFlow(options));

    await act(async () => {
      await result.current.restoreCompleted();
    });

    expect(options.refreshRecentNotes).toHaveBeenCalledTimes(1);
    expect(calls.filter((call) => call === "recent")).toHaveLength(1);
    expect(calls.at(-1)).toBe("restored");
    expect(options.onRestored).toHaveBeenCalledTimes(1);
  });
});
