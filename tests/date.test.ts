import { describe, expect, it } from "vite-plus/test";
import {
  formatEntryDate,
  isEntryDate,
  isOpenableDate,
  isSyncableDate,
  nextDay,
  parseDateQuery,
  previousDay,
  todayIn,
} from "../src/libraries/date";

describe("todayIn", () => {
  it("uses Asia/Tokyo, so 15:00 UTC is already the next day", () => {
    expect(todayIn(new Date("2026-12-08T14:59:59Z"))).toBe("2026-12-08");
    expect(todayIn(new Date("2026-12-08T15:00:00Z"))).toBe("2026-12-09");
  });
});

describe("isEntryDate", () => {
  it("accepts real days as YYYY-MM-DD", () => {
    expect(isEntryDate("2026-12-08")).toBe(true);
    expect(isEntryDate("2024-02-29")).toBe(true);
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
      expect(isEntryDate(value), value).toBe(false);
    }
  });
});

describe("isOpenableDate", () => {
  it("allows today and the past but never the future (a diary, not a planner)", () => {
    expect(isOpenableDate("2026-12-08", "2026-12-08")).toBe(true);
    expect(isOpenableDate("2020-01-01", "2026-12-08")).toBe(true);
    expect(isOpenableDate("2026-12-09", "2026-12-08")).toBe(false);
  });

  it("rejects invalid dates", () => {
    expect(isOpenableDate("2026-02-30", "2026-12-08")).toBe(false);
  });
});

describe("formatEntryDate", () => {
  it("formats as the date plus the English weekday of that calendar day", () => {
    expect(formatEntryDate("2026-12-08")).toBe("2026-12-08 Tue");
  });
});

describe("parseDateQuery", () => {
  const today = "2026-12-13";

  it("reads full dates in dash, slash and compact forms", () => {
    expect(parseDateQuery("2026-12-03", today)).toBe("2026-12-03");
    expect(parseDateQuery("2026/12/3", today)).toBe("2026-12-03");
    expect(parseDateQuery("20261203", today)).toBe("2026-12-03");
  });

  it("trims surrounding whitespace", () => {
    expect(parseDateQuery("  12/3 ", today)).toBe("2026-12-03");
  });

  it("reads a month and day as this year", () => {
    expect(parseDateQuery("12/1", today)).toBe("2026-12-01");
    expect(parseDateQuery("1-5", today)).toBe("2026-01-05");
    expect(parseDateQuery("12/13", today)).toBe("2026-12-13");
  });

  it("reads a compact four-digit month and day as this year", () => {
    expect(parseDateQuery("1203", today)).toBe("2026-12-03");
    expect(parseDateQuery("0105", today)).toBe("2026-01-05");
    expect(parseDateQuery("1214", today)).toBe("2025-12-14");
  });

  it("falls back to last year when this year's day is still ahead", () => {
    expect(parseDateQuery("12/14", today)).toBe("2025-12-14");
    expect(parseDateQuery("12/14", "2026-01-02")).toBe("2025-12-14");
  });

  it("rejects future full dates and impossible days", () => {
    expect(parseDateQuery("2026-12-14", today)).toBeNull();
    expect(parseDateQuery("2026-02-30", today)).toBeNull();
    expect(parseDateQuery("13/1", today)).toBeNull();
    expect(parseDateQuery("2/29", today)).toBeNull();
  });

  it("returns null for text that is not a date", () => {
    for (const query of ["", "  ", "today", "12", "2026", "12/", "1/2/3", "2026-12", "12/3 foo"]) {
      expect(parseDateQuery(query, today), query).toBeNull();
    }
  });
});

describe("previousDay", () => {
  it("steps back across month and year boundaries", () => {
    expect(previousDay("2026-12-13")).toBe("2026-12-12");
    expect(previousDay("2026-03-01")).toBe("2026-02-28");
    expect(previousDay("2026-01-01")).toBe("2025-12-31");
  });
});

describe("nextDay", () => {
  it("crosses month and year ends", () => {
    expect(nextDay("2026-02-28")).toBe("2026-03-01");
    expect(nextDay("2024-02-28")).toBe("2024-02-29");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
  });
});

describe("isSyncableDate", () => {
  it("accepts any past day, today, and tomorrow for a device whose clock runs ahead", () => {
    expect(isSyncableDate("2000-01-01", "2026-12-31")).toBe(true);
    expect(isSyncableDate("2026-12-31", "2026-12-31")).toBe(true);
    expect(isSyncableDate("2027-01-01", "2026-12-31")).toBe(true);
  });

  it("refuses the day after tomorrow and anything that is not a day", () => {
    expect(isSyncableDate("2027-01-02", "2026-12-31")).toBe(false);
    expect(isSyncableDate("2026-02-29", "2026-12-31")).toBe(false);
    expect(isSyncableDate("rooms", "2026-12-31")).toBe(false);
  });
});
