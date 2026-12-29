import { describe, expect, it } from "vite-plus/test";
import { dateInTokyo, formatDate, formatShortDate, isDate } from "../../src/diary/date";
import { typedDate } from "../../src/search/typed-date";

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

  it("is written with its weekday, and in short without the year if that is this one", () => {
    expect(formatDate("2026-01-02")).toBe("Fri, Jan 2, 2026");
    expect(formatShortDate("2026-01-02", "2026-12-31")).toBe("Jan 2");
    expect(formatShortDate("2025-01-02", "2026-12-31")).toBe("Jan 2, 2025");
  });
});

describe("a typed date", () => {
  it.each([
    ["today", "2026-03-10"],
    [" Yesterday ", "2026-03-09"],
    ["2025-12-31", "2025-12-31"],
    ["2025/1/2", "2025-01-02"],
    ["3/10", "2026-03-10"],
    ["3-11", "2025-03-11"],
    ["2/29", "2024-02-29"],
    ["３／１", "2026-03-01"],
  ])("%s is %s", (text, expected) => {
    expect(typedDate(text, "2026-03-10")).toBe(expected);
  });

  it.each(["2026-03-11", "2025-02-29", "13/1", "3", "3/10 rain", ""])("%s is none", (text) => {
    expect(typedDate(text, "2026-03-10")).toBeUndefined();
  });

  it("finds the last 29th of February over a year without one", () => {
    expect(typedDate("2/29", "2104-02-28")).toBe("2096-02-29");
  });
});
