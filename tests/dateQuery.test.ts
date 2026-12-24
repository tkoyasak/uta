import { describe, expect, it } from "vite-plus/test";
import { parseDateQuery, previousDay } from "../src/features/palette/dateQuery";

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
