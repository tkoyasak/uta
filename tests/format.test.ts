import { readFileSync } from "node:fs";
import { createFromBuffer } from "@dprint/formatter";
import { getPath } from "@dprint/markdown";
import { describe, expect, it } from "vite-plus/test";
import { configure, minimalChange } from "../src/features/editor/format";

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

describe("dprint markdown formatting", () => {
  it("normalizes a messy Japanese entry and keeps its emphasis", () => {
    const formatter = configure(createFromBuffer(readFileSync(getPath())));
    const text = formatter.formatText({
      filePath: "entry.md",
      fileText: "#今日\n* 朝\n*   昼\n\n\n\n今日は*楽しい*日。\n",
    });
    expect(text).toBe("#今日\n\n- 朝\n- 昼\n\n今日は*楽しい*日。\n");
  });
});
