import { describe, expect, it } from "vite-plus/test";
import { EntryDate, todayIn } from "../shared/date";
import { formatEntryDate } from "../src/libraries/date";

describe("todayIn", () => {
  it("uses Asia/Tokyo, so 15:00 UTC is already the next day", () => {
    expect(todayIn(new Date("2026-12-08T14:59:59Z"))).toBe("2026-12-08");
    expect(todayIn(new Date("2026-12-08T15:00:00Z"))).toBe("2026-12-09");
  });
});

describe("EntryDate", () => {
  it("accepts real days as YYYY-MM-DD", () => {
    expect(EntryDate.allows("2026-12-08")).toBe(true);
    expect(EntryDate.allows("2024-02-29")).toBe(true);
  });

  it("rejects impossible days and other formats", () => {
    for (const value of [
      "2026-02-29",
      "2026-13-01",
      "2026-12-32",
      "2026-1-08",
      "20261208",
      "",
      "abc",
      "/2026-12-08",
    ]) {
      expect(EntryDate.allows(value), value).toBe(false);
    }
  });
});

describe("formatEntryDate", () => {
  it("formats as the date plus the English weekday of that calendar day", () => {
    expect(formatEntryDate("2026-12-08")).toBe("2026-12-08 Tue");
  });
});
