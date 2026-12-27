import { describe, expect, it } from "vite-plus/test";
import { draftsIn } from "../../src/web/entries/draft";
import { createWorld } from "../support/world";

const KEY = "uta:draft:2026-01-02";
const draft = { body: "text\n", replaces: ["v1", "v2"], sent: "v2" };

describe("a draft", () => {
  it("is stored under its date with a format number, and listed", () => {
    const { drafts, stored } = createWorld().device();
    expect(drafts.write("2026-01-02", draft)).toBe(true);
    expect(JSON.parse(stored.get(KEY) ?? "")).toEqual({ format: 1, ...draft });
    expect(drafts.read("2026-01-02")).toEqual(draft);
    expect(drafts.dates()).toEqual(["2026-01-02"]);
  });

  it("is removed only while it holds the given body", () => {
    const { drafts } = createWorld().device();
    drafts.write("2026-01-02", draft);
    drafts.remove("2026-01-02", "another");
    expect(drafts.read("2026-01-02")).toEqual(draft);
    drafts.remove("2026-01-02", draft.body);
    expect(drafts.read("2026-01-02")).toBeUndefined();
  });

  it.each([
    ["of a format from a newer version", JSON.stringify({ format: 2, body: "x", replaces: [] })],
    ["without a format", JSON.stringify(draft)],
    ["with a body that is not text", JSON.stringify({ format: 1, body: 1, replaces: [] })],
    ["that is not JSON", "{"],
  ])("%s is neither read, listed, removed nor overwritten", (_, value) => {
    const { drafts, stored } = createWorld().device();
    stored.set(KEY, value);
    expect(drafts.read("2026-01-02")).toBeUndefined();
    expect(drafts.dates()).toEqual([]);
    drafts.remove("2026-01-02", "x");
    expect(drafts.write("2026-01-02", draft)).toBe(false);
    expect(stored.get(KEY)).toBe(value);
  });

  it("is not listed for a key that names no date", () => {
    const { drafts, stored } = createWorld().device();
    stored.set("uta:draft:someday", JSON.stringify({ format: 1, ...draft }));
    stored.set("theme", "dark");
    expect(drafts.dates()).toEqual([]);
  });

  it("only reports failure when the storage itself cannot be reached", () => {
    const drafts = draftsIn(() => {
      throw new Error("SecurityError");
    });
    expect(drafts.write("2026-01-02", draft)).toBe(false);
    expect(drafts.read("2026-01-02")).toBeUndefined();
    expect(drafts.dates()).toEqual([]);
    expect(() => drafts.remove("2026-01-02", draft.body)).not.toThrow();
  });
});
