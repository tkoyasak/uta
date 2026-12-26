import { describe, expect, it } from "vite-plus/test";
import { dateInTokyo, formatDay, isEntryDate } from "../../shared/date";

describe("a day in Tokyo", () => {
  it("starts at midnight there, not in UTC", () => {
    expect(dateInTokyo(new Date("2026-12-25T14:59:59Z"))).toBe("2026-12-25");
    expect(dateInTokyo(new Date("2026-12-25T15:00:00Z"))).toBe("2026-12-26");
  });
});

describe("an entry date", () => {
  it("is a day that exists, written as YYYY-MM-DD", () => {
    expect(["2026-12-26", "2024-02-29"].every(isEntryDate)).toBe(true);
    expect(
      ["2026-02-29", "2026-02-30", "2026-13-01", "2026-1-1", "today", ""].some(isEntryDate),
    ).toBe(false);
  });
});

describe("a day for people to read", () => {
  it("names the same day in every time zone, with its weekday", () => {
    expect(formatDay("2026-12-26")).toBe("Sat, Dec 26, 2026");
    expect(formatDay("2026-01-01")).toBe("Thu, Jan 1, 2026");
  });
});
