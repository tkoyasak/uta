import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { format, initSync } from "@uta/tidy-markdown";
import { describe, expect, it } from "vite-plus/test";
import { minimalChange } from "../src/features/editor/format";

initSync({
  module: readFileSync(
    createRequire(import.meta.url).resolve("@uta/tidy-markdown/tidy_markdown_bg.wasm"),
  ),
});

describe("minimalChange", () => {
  it("returns null when the text is unchanged", () => {
    expect(minimalChange("abc", "abc")).toBeNull();
  });

  it("replaces only the changed middle", () => {
    expect(minimalChange("hello world", "hello brave world")).toEqual({
      from: 6,
      to: 6,
      insert: "brave ",
    });
    expect(minimalChange("a-b-c", "a+b-c")).toEqual({ from: 1, to: 2, insert: "+" });
  });

  it("appends at the end", () => {
    expect(minimalChange("abc", "abc\n")).toEqual({ from: 3, to: 3, insert: "\n" });
  });

  it("deletes a span", () => {
    expect(minimalChange("abcdef", "abef")).toEqual({ from: 2, to: 4, insert: "" });
  });

  it("does not overlap prefix and suffix on repeated characters", () => {
    expect(minimalChange("aaa", "aa")).toEqual({ from: 2, to: 3, insert: "" });
  });
});

describe("markdown formatting", () => {
  it("normalizes a messy Japanese entry and keeps its emphasis", () => {
    expect(format("#今日\n* 朝\n*   昼\n\n\n\n今日は*楽しい*日。\n")).toBe(
      "#今日\n\n- 朝\n- 昼\n\n今日は*楽しい*日。\n",
    );
  });

  it("returns undefined for an entry that is already formatted", () => {
    expect(format("# 今日\n\n- 朝\n\n今日は*楽しい*日。😀\n")).toBeUndefined();
  });
});
