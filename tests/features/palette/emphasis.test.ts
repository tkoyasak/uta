import { describe, expect, it } from "vite-plus/test";
import { emphasize } from "../../../src/web/features/palette/emphasis";

const marked = (snippet: string, searched: string) =>
  emphasize(snippet, searched)
    .map(({ text, match }) => (match ? `[${text}]` : text))
    .join("");

describe("emphasis in a snippet", () => {
  it("marks every occurrence, in the snippet's own letters", () => {
    expect(marked("Rain, then more RAIN", "rain")).toBe("[Rain], then more [RAIN]");
  });

  it("marks one Japanese character", () => {
    expect(marked("雨のち雨", "雨")).toBe("[雨]のち[雨]");
  });

  it("finds text that has line breaks in the body", () => {
    expect(marked("one two", "one\n\n two")).toBe("[one two]");
  });

  it("folds the case of A to Z only, as the search does", () => {
    expect(marked("École İstanbul x", "école")).toBe("École İstanbul x");
    expect(marked("İİ abc", "ABC")).toBe("İİ [abc]");
  });

  it("leaves a snippet whole when nothing in it matches", () => {
    expect(emphasize("plain", "other")).toEqual([{ text: "plain", match: false }]);
    expect(emphasize("plain", "")).toEqual([{ text: "plain", match: false }]);
  });

  it("keeps markup in an entry as text", () => {
    expect(emphasize("<b>x</b>", "x").map(({ text }) => text)).toEqual(["<b>", "x", "</b>"]);
  });
});
