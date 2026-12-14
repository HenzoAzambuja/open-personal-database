import { describe, expect, it } from "vitest";
import { greetingForHour } from "../src/lib/greeting";
import { formatRelativeTime } from "../src/lib/relativeTime";

describe("greetingForHour", () => {
  it("uses the morning, afternoon and evening boundaries", () => {
    expect(greetingForHour(0)).toBe("Bom dia");
    expect(greetingForHour(11)).toBe("Bom dia");
    expect(greetingForHour(12)).toBe("Boa tarde");
    expect(greetingForHour(17)).toBe("Boa tarde");
    expect(greetingForHour(18)).toBe("Boa noite");
    expect(greetingForHour(23)).toBe("Boa noite");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-01-10T12:00:00Z");

  it("formats recent timestamps with short relative labels", () => {
    expect(formatRelativeTime("2026-01-10 11:59:40", now)).toBe("agora");
    expect(formatRelativeTime("2026-01-10 11:55:00", now)).toBe("há 5 min");
    expect(formatRelativeTime("2026-01-10 09:00:00", now)).toBe("há 3 h");
    expect(formatRelativeTime("2026-01-09 12:00:00", now)).toBe("ontem");
    expect(formatRelativeTime("2026-01-07 12:00:00", now)).toBe("há 3 dias");
  });

  it("falls back to a localized date for older timestamps", () => {
    const value = "2025-12-25 12:00:00";
    expect(formatRelativeTime(value, now)).toBe(
      new Date("2025-12-25T12:00:00Z").toLocaleDateString("pt-BR"),
    );
  });

  it("handles future, empty and invalid timestamps", () => {
    expect(formatRelativeTime("2026-01-11 12:00:00", now)).toBe("agora");
    expect(formatRelativeTime(null, now)).toBe("—");
    expect(formatRelativeTime("", now)).toBe("—");
    expect(formatRelativeTime("not-a-date", now)).toBe("not-a-date");
  });
});
