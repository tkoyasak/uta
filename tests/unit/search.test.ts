import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { emphasize } from "../../src/search/emphasis";
import { search } from "../../src/search/search";
import type { Results } from "../../src/search/search";
import { typedDate } from "../../src/search/typed-date";

const days = (...dates: Array<string>) => dates.map((date) => ({ date, snippet: "" }));

function setup() {
  const find = vi.fn<Parameters<typeof search>[0]>();
  const superseded = new AbortController();
  let resume: (() => void) | undefined;
  const shown: Array<Results> = [];
  const whenWanted = () =>
    new Promise<void>((resolve) => {
      resume = resolve;
    });
  const done = (async () => {
    for await (const results of search(find, whenWanted, superseded.signal)) {
      shown.push(results);
    }
  })();
  return { find, superseded, shown, done, wantMore: () => resume?.() };
}

describe("a search", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("asks only after a pause in the typing", async () => {
    const { find, superseded, done } = setup();
    await vi.advanceTimersByTimeAsync(199);
    superseded.abort(new Error("Typed on"));
    await expect(done).rejects.toThrow("Typed on");
    expect(find).not.toHaveBeenCalled();
  });

  it("adds the older matches when they are wanted, up to the last page", async () => {
    const { find, shown, done, wantMore } = setup();
    find.mockResolvedValueOnce({ matches: days("2026-01-03", "2026-01-02"), more: true });
    find.mockResolvedValueOnce({ matches: days("2026-01-01"), more: false });
    await vi.advanceTimersByTimeAsync(200);
    expect(find).toHaveBeenCalledTimes(1);
    wantMore();
    await done;
    expect(find.mock.calls.map(([before]) => before)).toEqual([undefined, "2026-01-02"]);
    expect(shown.at(-1)).toEqual({
      matches: days("2026-01-03", "2026-01-02", "2026-01-01"),
      status: "done",
    });
  });

  it("keeps the matches it has while the next page fails", async () => {
    const { find, shown, done, wantMore } = setup();
    find.mockResolvedValueOnce({ matches: days("2026-01-03"), more: true });
    find.mockRejectedValueOnce(new Error("Offline"));
    find.mockResolvedValueOnce({ matches: days("2026-01-01"), more: false });
    await vi.advanceTimersByTimeAsync(200);
    wantMore();
    await vi.advanceTimersByTimeAsync(0);
    expect(shown.at(-1)).toEqual({ matches: days("2026-01-03"), status: "retrying" });
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(shown.at(-1)?.matches).toEqual(days("2026-01-03", "2026-01-01"));
  });
});

const marked = (snippet: string, searched: string) =>
  emphasize(snippet, searched)
    .map(({ text, isMatch }) => (isMatch ? `[${text}]` : text))
    .join("");

describe("the emphasis in a match", () => {
  it.each([
    ["Rain and rain", "rain", "[Rain] and [rain]"],
    ["1+1 (a)", "+1 (", "1[+1 (]a)"],
    ["a b", "a\n\nb", "[a b]"],
    ["cut of", "off", "cut of"],
  ])("of %s for %j is %s", (snippet, searched, expected) => {
    expect(marked(snippet, searched)).toBe(expected);
  });
});

describe("a typed date", () => {
  it.each([
    ["today", "2026-03-10"],
    [" Yesterday ", "2026-03-09"],
    ["2025-12-31", "2025-12-31"],
    ["2025/1/2", "2025-01-02"],
    ["3/10", "2026-03-10"],
    ["3-11", "2025-03-11"],
    ["2/29", "2024-02-29"],
    ["３／１", "2026-03-01"],
  ])("%s is %s", (text, expected) => {
    expect(typedDate(text, "2026-03-10")).toBe(expected);
  });

  it.each(["2026-03-11", "2025-02-29", "13/1", "3", "3/10 rain", ""])("%s is none", (text) => {
    expect(typedDate(text, "2026-03-10")).toBeUndefined();
  });

  it("finds the last 29th of February over a year without one", () => {
    expect(typedDate("2/29", "2104-02-28")).toBe("2096-02-29");
  });
});
