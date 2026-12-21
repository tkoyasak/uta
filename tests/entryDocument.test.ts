import { describe, expect, it } from "vite-plus/test";
import { isEditable } from "../src/features/editor/entryDocument";

const opening = { loaded: false, hasCopy: false, synced: false };

describe("isEditable", () => {
  it("waits for the device's own copy before anything else", () => {
    expect(isEditable(opening)).toBe(false);
  });

  it("opens a date the device holds a copy of without the server", () => {
    expect(isEditable({ ...opening, loaded: true, hasCopy: true })).toBe(true);
  });

  it("keeps a date the device has no copy of read-only until the server's text arrives", () => {
    expect(isEditable({ ...opening, loaded: true })).toBe(false);
    expect(isEditable({ ...opening, loaded: true, synced: true })).toBe(true);
  });
});
