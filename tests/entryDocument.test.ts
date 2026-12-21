import { describe, expect, it } from "vite-plus/test";
import { isEditable } from "../src/features/editor/opening";
import type { Opening } from "../src/features/editor/opening";

const opening: Opening = {
  loaded: false,
  hasCopy: false,
  synced: false,
  unreachable: false,
  index: "unlisted",
};

describe("isEditable", () => {
  it("waits for the device's own copy before anything else", () => {
    expect(isEditable(opening)).toBe(false);
  });

  it("opens a date the device holds a copy of without the server", () => {
    expect(isEditable({ ...opening, loaded: true, hasCopy: true })).toBe(true);
  });

  it("keeps a date the device has no copy of read-only while the server may still answer", () => {
    expect(isEditable({ ...opening, loaded: true })).toBe(false);
    expect(isEditable({ ...opening, loaded: true, synced: true })).toBe(true);
  });

  it("opens a date the index has no entry for once the server cannot be reached", () => {
    expect(isEditable({ ...opening, loaded: true, unreachable: true })).toBe(true);
  });

  it("keeps an indexed date, or one the device has never had an index for, waiting for the server", () => {
    expect(isEditable({ ...opening, loaded: true, unreachable: true, index: "listed" })).toBe(
      false,
    );
    expect(
      isEditable({ ...opening, loaded: true, unreachable: true, index: "never-fetched" }),
    ).toBe(false);
  });
});
