import { type } from "arktype";
import { describe, expect, it } from "vite-plus/test";
import { applyUpdate, Doc, encodeStateAsUpdate } from "yjs";
import {
  BODY_TEXT,
  EntryDateRange,
  isStoredOn,
  isVersionDue,
  planSave,
  SaveEntryInput,
  SearchQuery,
  seedUpdate,
  snippetAround,
  storedSnapshot,
  VERSION_INTERVAL_MS,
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

describe("SaveEntryInput", () => {
  it("caps the body at 200,000 characters", () => {
    expect(SaveEntryInput.allows({ date: "2026-12-08", body: "a".repeat(200_000) })).toBe(true);
    expect(SaveEntryInput.allows({ date: "2026-12-08", body: "a".repeat(200_001) })).toBe(false);
  });

  it("rejects a malformed date before the handler runs", () => {
    expect(SaveEntryInput.allows({ date: "2026-12-8", body: "a" })).toBe(false);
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

describe("SearchQuery", () => {
  it("trims the query and rejects a blank or oversized one", () => {
    expect(SearchQuery("  映画 ")).toBe("映画");
    expect(SearchQuery("   ")).toBeInstanceOf(type.errors);
    expect(SearchQuery("a".repeat(201))).toBeInstanceOf(type.errors);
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

const bodyOf = (doc: Doc) => doc.getText(BODY_TEXT).toString();

const synced = () => {
  const server = new Doc();
  const device = new Doc();
  device.getText(BODY_TEXT).insert(0, "朝は雨。昼は晴れ。");
  applyUpdate(server, encodeStateAsUpdate(device));
  return { server, device };
};

describe("isStoredOn", () => {
  it("is true once the server holds everything the device has", () => {
    const { server, device } = synced();
    expect(isStoredOn(storedSnapshot(server), device)).toBe(true);
  });

  it("is false while the server lacks an insertion", () => {
    const { server, device } = synced();
    device.getText(BODY_TEXT).insert(0, "日曜。");
    expect(isStoredOn(storedSnapshot(server), device)).toBe(false);
  });

  it("is false while the server lacks a deletion, which moves no state vector", () => {
    const { server, device } = synced();
    device.getText(BODY_TEXT).delete(0, 4);
    expect(isStoredOn(storedSnapshot(server), device)).toBe(false);
  });

  it("is true once the server has the deletion, though it collected the deleted text", () => {
    const { server, device } = synced();
    device.getText(BODY_TEXT).delete(0, 4);
    applyUpdate(server, encodeStateAsUpdate(device));
    expect(isStoredOn(storedSnapshot(server), device)).toBe(true);
  });
});

describe("seedUpdate", () => {
  it("puts the stored body into an empty document", () => {
    const doc = new Doc();
    applyUpdate(doc, seedUpdate("朝は雨。"));
    expect(bodyOf(doc)).toBe("朝は雨。");
  });

  it("leaves one copy when the same body is seeded twice", () => {
    const doc = new Doc();
    applyUpdate(doc, seedUpdate("朝は雨。"));
    applyUpdate(doc, seedUpdate("朝は雨。"));
    expect(bodyOf(doc)).toBe("朝は雨。");
  });

  it("leaves one copy when two devices each seeded and edited before merging", () => {
    const left = new Doc();
    const right = new Doc();
    applyUpdate(left, seedUpdate("朝は雨。"));
    applyUpdate(right, seedUpdate("朝は雨。"));
    left.getText(BODY_TEXT).insert(4, "昼は晴れ。");
    right.getText(BODY_TEXT).insert(0, "日曜。");
    applyUpdate(left, encodeStateAsUpdate(right));
    applyUpdate(right, encodeStateAsUpdate(left));
    expect(bodyOf(left)).toBe("日曜。朝は雨。昼は晴れ。");
    expect(bodyOf(right)).toBe(bodyOf(left));
  });
});

describe("isVersionDue", () => {
  const at = 1_000_000;

  it("records the first non-blank body and skips a blank one", () => {
    expect(isVersionDue("朝は雨。", null, at, false)).toBe(true);
    expect(isVersionDue(" \n", null, at, false)).toBe(false);
  });

  it("never records the body that is already the newest version", () => {
    const newest = { body: "朝は雨。", recordedAt: at };
    expect(isVersionDue("朝は雨。", newest, at + VERSION_INTERVAL_MS, true)).toBe(false);
  });

  it("records a changed body once the interval has passed", () => {
    const newest = { body: "朝は雨。", recordedAt: at };
    expect(isVersionDue("朝は晴れ。", newest, at + VERSION_INTERVAL_MS - 1, false)).toBe(false);
    expect(isVersionDue("朝は晴れ。", newest, at + VERSION_INTERVAL_MS, false)).toBe(true);
  });

  it("records a changed body when the last device leaves, whatever the interval", () => {
    const newest = { body: "朝は雨。", recordedAt: at };
    expect(isVersionDue("朝は晴れ。", newest, at + 1, true)).toBe(true);
  });

  it("records a cleared body, so the text before it can be recovered", () => {
    const newest = { body: "朝は雨。", recordedAt: at };
    expect(isVersionDue("", newest, at + VERSION_INTERVAL_MS, false)).toBe(true);
  });
});
