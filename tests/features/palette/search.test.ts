import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { FoundPage } from "../../../src/web/entries/api";
import { createSearch } from "../../../src/web/features/palette/search";
import type { Results } from "../../../src/web/features/palette/search";

interface Request {
  text: string;
  before: string | undefined;
  signal: AbortSignal;
  answer(dates: Array<string>, more?: boolean): Promise<void>;
  fail(): Promise<void>;
}

function setup() {
  const requests: Array<Request> = [];
  let shown: Results = { matches: [], more: false, status: "idle" };
  const search = createSearch(
    (text, before, signal) => {
      const { promise, resolve, reject } = Promise.withResolvers<FoundPage>();
      // Not silent after an abort: a server that was already answering is not either.
      requests.push({
        text,
        before,
        signal,
        async answer(dates, more = false) {
          resolve({ matches: dates.map((date) => ({ date, snippet: text })), more });
          await vi.advanceTimersByTimeAsync(0);
        },
        async fail() {
          reject(new Error("offline"));
          await vi.advanceTimersByTimeAsync(0);
        },
      });
      return promise;
    },
    (results) => {
      shown = results;
    },
  );
  const type = async (text: string) => {
    search.setText(text);
    await vi.advanceTimersByTimeAsync(200);
  };
  return {
    search,
    type,
    requests,
    request: (index = requests.length - 1) => requests[index]!,
    status: () => shown.status,
    dates: () => shown.matches.map(({ date }) => date),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("searching while typing", () => {
  it("asks once, for the text where typing paused", async () => {
    const { search, requests, status } = setup();
    for (const text of ["r", "ra", "rain"]) {
      search.setText(text);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(status()).toBe("searching");
    await vi.advanceTimersByTimeAsync(200);
    expect(requests.map(({ text }) => text)).toEqual(["rain"]);
  });

  it("cancels the outdated request", async () => {
    const { type, request } = setup();
    await type("a");
    await type("ab");
    expect(request(0).signal.aborted).toBe(true);
    expect(request(1).signal.aborted).toBe(false);
  });

  it("drops the matches of an older text at once", async () => {
    const { search, type, request, dates } = setup();
    await type("a");
    await request().answer(["2026-01-01"]);
    search.setText("ab");
    expect(dates()).toEqual([]);
  });

  it("ignores an answer for an older text that arrives late", async () => {
    const { type, request, dates } = setup();
    await type("a");
    await type("ab");
    await request(1).answer(["2026-02-02"]);
    await request(0).answer(["2026-01-01"]);
    expect(dates()).toEqual(["2026-02-02"]);
  });

  it("stops at an empty text", async () => {
    const { type, request, requests, status } = setup();
    await type("a");
    await type("");
    expect(request().signal.aborted).toBe(true);
    expect(status()).toBe("idle");
    expect(requests).toHaveLength(1);
  });
});

describe("a search that fails", () => {
  it("tries again by itself", async () => {
    const { type, request, requests, status, dates } = setup();
    await type("a");
    await request().fail();
    expect(status()).toBe("retrying");
    await vi.advanceTimersByTimeAsync(1000);
    expect(requests).toHaveLength(2);
    await request().answer(["2026-01-01"]);
    expect(status()).toBe("done");
    expect(dates()).toEqual(["2026-01-01"]);
  });

  it("keeps trying, more and more slowly, until the server answers", async () => {
    const { type, request, requests, status } = setup();
    await type("a");
    for (const wait of [1000, 2000, 4000, 8000, 8000]) {
      const before = requests.length;
      await request().fail();
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(requests).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(requests).toHaveLength(before + 1);
    }
    await request().answer([]);
    expect(status()).toBe("done");
  });

  it("tries again when no answer comes", async () => {
    const { type, request, requests, status, dates } = setup();
    await type("a");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(status()).toBe("retrying");
    await vi.advanceTimersByTimeAsync(1000);
    expect(requests).toHaveLength(2);
    await request().answer(["2026-01-01"]);
    expect(dates()).toEqual(["2026-01-01"]);
  });

  it("does not try again once the text has changed", async () => {
    const { type, request, requests } = setup();
    await type("a");
    await request().fail();
    await type("b");
    await vi.advanceTimersByTimeAsync(5000);
    expect(requests.map(({ text }) => text)).toEqual(["a", "b"]);
  });
});

describe("older matches", () => {
  it("are asked for from the last date shown, and follow the newer ones", async () => {
    const { search, type, request, dates } = setup();
    await type("a");
    await request().answer(["2026-03-01", "2026-02-01"], true);
    search.loadMore();
    expect(request().before).toBe("2026-02-01");
    await request().answer(["2026-01-01"]);
    expect(dates()).toEqual(["2026-03-01", "2026-02-01", "2026-01-01"]);
  });

  it("are asked for once at a time, and not past the last one", async () => {
    const { search, type, request, requests } = setup();
    await type("a");
    await request().answer(["2026-02-01"], true);
    search.loadMore();
    search.loadMore();
    await request().answer(["2026-01-01"]);
    search.loadMore();
    expect(requests).toHaveLength(2);
  });

  it("stay when the next page fails, which is asked for again", async () => {
    const { search, type, request, dates, status } = setup();
    await type("a");
    await request().answer(["2026-02-01"], true);
    search.loadMore();
    await request().fail();
    expect([status(), dates()]).toEqual(["retrying", ["2026-02-01"]]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(request().before).toBe("2026-02-01");
    await request().answer(["2026-01-01"]);
    expect(dates()).toEqual(["2026-02-01", "2026-01-01"]);
  });
});
