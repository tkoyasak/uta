import { describe, expect, it } from "vite-plus/test";
import { EVICT_AFTER_MS, isEvictable, markedDates } from "../src/entities/entries/device";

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
