import { describe, expect, it } from "vite-plus/test";
import { createWorld } from "../support/world";

const KEY = "uta:draft:2026-01-01";

describe("a draft", () => {
  it("is stored under its date, in the format that earlier versions of the app wrote", () => {
    const { items, drafts } = createWorld().machine();
    drafts.overwrite("2026-01-01", { body: "a", replaces: ["v1"], sent: "v2" });
    expect(JSON.parse(items.get(KEY) ?? "")).toEqual({
      format: 1,
      body: "a",
      replaces: ["v1"],
      sent: "v2",
    });
    expect(drafts.read("2026-01-01")).toEqual({ body: "a", replaces: ["v1"], sent: "v2" });
    expect(drafts.dates()).toEqual(["2026-01-01"]);
  });

  it("of a later format is neither read nor written over", () => {
    const { items, drafts } = createWorld().machine();
    const later = JSON.stringify({ format: 2, text: "a" });
    items.set(KEY, later);
    drafts.overwrite("2026-01-01", { body: "b", replaces: [] });
    expect(items.get(KEY)).toBe(later);
    expect(drafts.read("2026-01-01")?.body).toBe("b");
    expect(drafts.isStored("2026-01-01", "b")).toBe(false);
  });

  it("is not listed for a key without a date, or without a draft", () => {
    const { items, drafts } = createWorld().machine();
    items.set("uta:draft:x", JSON.stringify({ format: 1, body: "a", replaces: [] }));
    items.set("uta:draft:2026-01-02", "{");
    items.set("other", "a");
    expect(drafts.dates()).toEqual([]);
  });
});
