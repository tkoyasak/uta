import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { asking } from "../../src/diary/ask";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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
