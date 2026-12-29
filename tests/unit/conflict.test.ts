import { describe, expect, it } from "vite-plus/test";
import { compare } from "../../src/conflict/compare";

// Long, and without a pattern that a comparison could use.
function digits(seed: number, length: number) {
  let value = seed + 1;
  return Array.from({ length }, () => {
    value = (value * 48_271) % 2_147_483_647;
    return value % 10;
  }).join("");
}

describe("comparing two texts", () => {
  it("marks only what differs in a long text", () => {
    const own = Array.from({ length: 1000 }, (_, line) => digits(line, 40));
    const other = own.with(100, "first").with(500, "second").with(900, "third").join("\n");
    const parts = compare(own.join("\n"), other);
    const marked = parts.filter(({ differs }) => differs).map(({ text }) => text);
    expect(marked).toEqual(["first", "second", "third"]);
    expect(parts.map(({ text }) => text).join("")).toBe(other);
  });

  it("marks the place where only the own text says more", () => {
    expect(compare("a b c", "a c")).toContainEqual({ text: "", differs: true });
  });

  it("does not take long over two long texts that have nothing in common", () => {
    const start = performance.now();
    compare(digits(1, 20_000), digits(2, 20_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
