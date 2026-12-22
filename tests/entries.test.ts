import { type } from "arktype";
import { describe, expect, it } from "vite-plus/test";
import {
  EntryDateRange,
  EntryParams,
  planSave,
  SaveEntryBody,
  SearchParams,
  snippetAround,
} from "../src/entities/entries/entries";

describe("EntryDateRange", () => {
  it("accepts a range of real days", () => {
    expect(EntryDateRange.allows({ from: "2026-12-01", to: "2026-12-31" })).toBe(true);
  });

  it("rejects impossible days, so the calendar query never reaches D1 with them", () => {
    expect(EntryDateRange.allows({ from: "2026-02-30", to: "2026-12-31" })).toBe(false);
    expect(EntryDateRange.allows({ from: "2026-12-01" })).toBe(false);
  });
});

describe("SaveEntryBody", () => {
  it("caps the body at 200,000 characters", () => {
    expect(SaveEntryBody.allows({ body: "a".repeat(200_000) })).toBe(true);
    expect(SaveEntryBody.allows({ body: "a".repeat(200_001) })).toBe(false);
  });
});

describe("EntryParams", () => {
  it("rejects a malformed date before the handler runs", () => {
    expect(EntryParams.allows({ date: "2026-12-08" })).toBe(true);
    expect(EntryParams.allows({ date: "2026-12-8" })).toBe(false);
  });
});

describe("planSave", () => {
  it("deletes the entry when the body is blank, so there is no separate delete button", () => {
    expect(planSave("")).toEqual({ kind: "delete" });
    expect(planSave("  \n\t ")).toEqual({ kind: "delete" });
  });

  it("stores the body verbatim, including surrounding whitespace", () => {
    expect(planSave("  今日は晴れ\n")).toEqual({ kind: "upsert", body: "  今日は晴れ\n" });
  });
});

describe("SearchParams", () => {
  it("trims the query and rejects a blank or oversized one", () => {
    expect(SearchParams({ q: "  映画 " })).toEqual({ q: "映画" });
    expect(SearchParams({ q: "   " })).toBeInstanceOf(type.errors);
    expect(SearchParams({ q: "a".repeat(201) })).toBeInstanceOf(type.errors);
  });
});

describe("snippetAround", () => {
  it("keeps the given context before and after the match and marks both cuts", () => {
    expect(snippetAround("0123456789映画0123456789", "映画", { before: 2, after: 4 })).toBe(
      "…89映画0123…",
    );
  });

  it("leaves a short body whole, without marks", () => {
    expect(snippetAround("今日は映画を観た", "映画", { before: 20, after: 20 })).toBe(
      "今日は映画を観た",
    );
  });

  it("collapses newlines into single spaces", () => {
    expect(snippetAround("朝\n\n映画\n夜", "映画", { before: 5, after: 5 })).toBe("朝 映画 夜");
  });

  it("does not split an emoji at the cut", () => {
    expect(snippetAround("a😀bcd", "bcd", { before: 1, after: 1 })).toBe("…😀bcd");
  });
});
