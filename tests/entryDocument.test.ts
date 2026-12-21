import { describe, expect, it } from "vite-plus/test";
import { isEditable } from "../src/features/editor/entryDocument";

const opening = { loaded: false, hasCopy: false, hasEntry: false, synced: false };

describe("isEditable", () => {
  it("waits for the device's own copy before anything else", () => {
    expect(isEditable(opening)).toBe(false);
  });

  it("opens a date the device holds a copy of without the server", () => {
    expect(isEditable({ ...opening, loaded: true, hasCopy: true, hasEntry: true })).toBe(true);
  });

  it("opens a date that had no entry as a new document without the server", () => {
    expect(isEditable({ ...opening, loaded: true })).toBe(true);
  });

  it("keeps a date with an entry the device lacks read-only until the server's text arrives", () => {
    expect(isEditable({ ...opening, loaded: true, hasEntry: true })).toBe(false);
    expect(isEditable({ ...opening, loaded: true, hasEntry: true, synced: true })).toBe(true);
  });
});
