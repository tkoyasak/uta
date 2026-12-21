import { describe, expect, it } from "vite-plus/test";
import { markedDates } from "../src/entities/entries/device";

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
