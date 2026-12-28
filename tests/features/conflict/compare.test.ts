import { describe, expect, it } from "vite-plus/test";
import { presentableDiff } from "../../../src/lib/diff";
import { compare } from "../../../src/web/features/conflict/compare";
import { digits } from "../../support/digits";

const compared = (mine: string, theirs: string) => {
  const parts = compare(presentableDiff, mine, theirs);
  return {
    marked: parts.filter(({ differs }) => differs).map(({ text }) => text),
    whole: parts.map(({ text }) => text).join(""),
  };
};

describe("compare", () => {
  it("marks only what differs in a long text", () => {
    const mine = Array.from({ length: 1000 }, (_, line) => digits(line, 40));
    const theirs = mine.with(100, "first").with(500, "second").with(900, "third");
    const { marked, whole } = compared(mine.join("\n"), theirs.join("\n"));
    expect(marked).toEqual(["first", "second", "third"]);
    expect(whole).toBe(theirs.join("\n"));
  });

  it("does not take long over two long texts that have nothing in common", () => {
    const theirs = digits(2, 20_000);
    const start = performance.now();
    const { whole } = compared(digits(1, 20_000), theirs);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(whole).toBe(theirs);
  });
});
