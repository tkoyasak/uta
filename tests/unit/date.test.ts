import { describe, expect, it } from "vite-plus/test";
import {
  dateInTokyo,
  formatDate,
  formatIsoDate,
  formatShortDate,
  isDate,
} from "../../src/diary/date";

describe("a date", () => {
  it("changes at midnight in Tokyo", () => {
    expect(dateInTokyo(new Date("2026-01-01T14:59:59Z"))).toBe("2026-01-01");
    expect(dateInTokyo(new Date("2026-01-01T15:00:00Z"))).toBe("2026-01-02");
  });

  it.each([
    ["2024-02-29", true],
    ["2026-02-29", false],
    ["2026-1-1", false],
    ["2026-01-01T00:00:00Z", false],
    ["today", false],
  ])("%s is one: %s", (text, expected) => {
    expect(isDate(text)).toBe(expected);
  });

  it("is written in the ISO form with its weekday behind it", () => {
    expect(formatIsoDate("2026-12-30")).toBe("2026-12-30 Wed");
  });

  it("is written with its weekday, and in short without the year if that is this one", () => {
    expect(formatDate("2026-01-02")).toBe("Fri, Jan 2, 2026");
    expect(formatShortDate("2026-01-02", "2026-12-31")).toBe("Jan 2");
    expect(formatShortDate("2025-01-02", "2026-12-31")).toBe("Jan 2, 2025");
  });
});
