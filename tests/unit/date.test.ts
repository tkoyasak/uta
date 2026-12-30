import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { formatIsoDate, formatShortDate, isDate, todayInTokyo } from "../../src/shared/date";

describe("a date", () => {
  afterEach(() => void vi.useRealTimers());

  it("changes at midnight in Tokyo", () => {
    vi.useFakeTimers({ now: Temporal.Instant.from("2026-01-01T14:59:59Z") });
    expect(todayInTokyo()).toBe("2026-01-01");
    vi.advanceTimersByTime(1000);
    expect(todayInTokyo()).toBe("2026-01-02");
  });

  it.each([
    ["2024-02-29", true],
    ["2026-02-29", false],
    ["2026-1-1", false],
    ["20260101", false],
    ["2026-01-01[u-ca=japanese]", false],
    ["2026-01-01T00:00:00Z", false],
    ["today", false],
  ])("%s is one: %s", (text, expected) => {
    expect(isDate(text)).toBe(expected);
  });

  it("is written in the ISO form with its weekday behind it", () => {
    expect(formatIsoDate("2026-12-30")).toBe("2026-12-30 Wed");
  });

  it("is written in short without the year if that is this one", () => {
    expect(formatShortDate("2026-01-02", "2026-12-31")).toBe("Jan 2");
    expect(formatShortDate("2025-01-02", "2026-12-31")).toBe("Jan 2, 2025");
  });
});
