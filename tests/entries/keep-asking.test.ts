import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { keepAsking } from "../../src/web/entries/keep-asking";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Asks for a text, and keeps each try open until the test ends it. */
function setup() {
  const tries: Array<PromiseWithResolvers<string> & { signal: AbortSignal }> = [];
  const answers: Array<string> = [];
  let failures = 0;
  const stop = keepAsking(
    (signal) => {
      const answer = Promise.withResolvers<string>();
      tries.push({ ...answer, signal });
      return answer.promise;
    },
    (answer) => answers.push(answer),
    () => failures++,
  );
  return {
    tries,
    answers,
    stop,
    failures: () => failures,
    async answer(index: number, text: string) {
      tries[index]!.resolve(text);
      await pass(0);
    },
    async fail(index: number) {
      tries[index]!.reject(new Error("offline"));
      await pass(0);
    },
  };
}

describe("asking until there is an answer", () => {
  it("asks once if the answer comes", async () => {
    const { tries, answers, answer, failures } = setup();
    await answer(0, "yes");
    await pass(60_000);
    expect(answers).toEqual(["yes"]);
    expect(tries).toHaveLength(1);
    expect(failures()).toBe(0);
  });

  it("asks again after a failure, more and more slowly, for as long as it takes", async () => {
    const { tries, answers, answer, fail, failures } = setup();
    for (const [index, delay] of [1000, 2000, 4000, 8000, 8000].entries()) {
      await fail(index);
      expect(failures()).toBe(index + 1);
      await pass(delay - 1);
      expect(tries).toHaveLength(index + 1);
      await pass(1);
      expect(tries).toHaveLength(index + 2);
    }
    await answer(5, "at last");
    expect(answers).toEqual(["at last"]);
  });

  it("gives up on a try without an answer after 10 seconds, and asks again", async () => {
    const { tries, failures } = setup();
    await pass(9999);
    expect(failures()).toBe(0);
    await pass(1);
    expect(failures()).toBe(1);
    expect(tries[0]?.signal.aborted).toBe(true);
    await pass(1000);
    expect(tries).toHaveLength(2);
    expect(tries[1]?.signal.aborted).toBe(false);
  });

  it("ignores what still comes from a try that it gave up", async () => {
    const { tries, answers, answer, fail, failures } = setup();
    await pass(11_000);
    await answer(0, "too late");
    expect(answers).toEqual([]);
    await answer(1, "in time");
    expect(answers).toEqual(["in time"]);
    await fail(0);
    await pass(60_000);
    expect(failures()).toBe(1);
    expect(tries).toHaveLength(2);
  });

  it("is silent once it is stopped, during a try and between two", async () => {
    const during = setup();
    during.stop();
    expect(during.tries[0]?.signal.aborted).toBe(true);
    await during.answer(0, "no");
    await pass(60_000);
    expect(during.answers).toEqual([]);
    expect(during.failures()).toBe(0);
    expect(during.tries).toHaveLength(1);

    const between = setup();
    await between.fail(0);
    between.stop();
    await pass(60_000);
    expect(between.tries).toHaveLength(1);
  });
});
