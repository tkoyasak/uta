import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { asking } from "../../src/diary/ask";
import { search } from "../../src/search/search";
import type { Results } from "../../src/search/search";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const days = (...dates: Array<string>) => dates.map((date) => ({ date, snippet: "" }));

describe("asking the server", () => {
  it("goes on until it answers, ever more slowly", async () => {
    let tries = 0;
    const answers: Array<string | undefined> = [];
    async function ask() {
      tries++;
      if (tries < 6) {
        throw new Error("Offline");
      }
      return "answer";
    }
    const done = (async () => {
      for await (const answer of asking(ask, new AbortController().signal)) {
        answers.push(answer);
      }
    })();
    for (const [index, ms] of [1000, 2000, 4000, 8000, 8000].entries()) {
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(tries).toBe(index + 1);
      await vi.advanceTimersByTimeAsync(1);
    }
    await done;
    expect(answers).toEqual([undefined, undefined, undefined, undefined, undefined, "answer"]);
  });

  it("gives up on a request without an answer, and asks again", async () => {
    const late = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(late.signal);
    const ask = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockImplementationOnce(
        (signal) =>
          new Promise((_, reject) => {
            signal.addEventListener("abort", () => reject(new Error("Aborted")));
          }),
      )
      .mockResolvedValue("answer");
    const answers = asking(ask, new AbortController().signal);
    const first = answers.next();
    late.abort();
    expect(await first).toEqual({ done: false, value: undefined });
    const second = answers.next();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await second).toEqual({ done: false, value: "answer" });
  });

  it("ends when the answer is not wanted any more", async () => {
    const wanted = new AbortController();
    const answers = asking(async () => {
      throw new Error("Offline");
    }, wanted.signal);
    await answers.next();
    const next = answers.next();
    wanted.abort(new Error("Closed"));
    await expect(next).rejects.toThrow("Closed");
  });
});

function setup() {
  const find = vi.fn<Parameters<typeof search>[0]>();
  const outdated = new AbortController();
  let resume: (() => void) | undefined;
  const shown: Array<Results> = [];
  const isWanted = () =>
    new Promise<void>((resolve) => {
      resume = resolve;
    });
  const done = (async () => {
    for await (const results of search(find, isWanted, outdated.signal)) {
      shown.push(results);
    }
  })();
  return { find, outdated, shown, done, wantMore: () => resume?.() };
}

describe("a search", () => {
  it("asks only after a pause in the typing", async () => {
    const { find, outdated, done } = setup();
    await vi.advanceTimersByTimeAsync(199);
    outdated.abort(new Error("Typed on"));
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
