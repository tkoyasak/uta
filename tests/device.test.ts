import { describe, expect, it } from "vite-plus/test";
import {
  EVICT_AFTER_MS,
  draftAddition,
  isEvictable,
  markedDates,
} from "../src/entities/entries/device";

describe("markedDates", () => {
  it("marks the indexed dates and the dates written on this device but not yet stored", () => {
    const unstored = new Map([["2026-12-22", "text" as const]]);
    expect(markedDates(new Set(["2026-12-01"]), unstored)).toEqual(
      new Set(["2026-12-01", "2026-12-22"]),
    );
  });

  it("unmarks an indexed date this device emptied but the server has not stored yet", () => {
    const unstored = new Map([["2026-12-01", "blank" as const]]);
    expect(markedDates(new Set(["2026-12-01", "2026-12-02"]), unstored)).toEqual(
      new Set(["2026-12-02"]),
    );
  });
});

describe("isEvictable", () => {
  const opened = Date.UTC(2026, 11, 1);

  it("keeps a copy opened within the last 30 days", () => {
    expect(isEvictable(opened, opened + EVICT_AFTER_MS - 1)).toBe(false);
  });

  it("lets a copy go once 30 days pass without the date being opened", () => {
    expect(isEvictable(opened, opened + EVICT_AFTER_MS)).toBe(true);
  });
});

describe("draftAddition", () => {
  it("adds a draft to an empty body as it is", () => {
    expect(draftAddition("", "朝の散歩")).toBe("朝の散歩");
  });

  it("puts one blank line between the body and the draft", () => {
    expect(draftAddition("昼", "夜")).toBe("\n\n夜");
    expect(draftAddition("昼\n", "夜")).toBe("\n夜");
    expect(draftAddition("昼\n\n", "夜")).toBe("夜");
  });

  it("adds nothing when the body already holds the draft", () => {
    expect(draftAddition("昼", "昼")).toBeNull();
  });

  it("adds nothing when the body already ends with the draft from an earlier pickup", () => {
    expect(draftAddition("昼\n\n夜", "夜")).toBeNull();
  });

  it("adds nothing for a blank draft", () => {
    expect(draftAddition("昼", " \n")).toBeNull();
  });
});
