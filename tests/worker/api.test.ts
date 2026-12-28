import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { fetchDates, fetchEntry, findEntries, storeEntry } from "../../src/api/functions";
import { MAX_BODY_BYTES } from "../../src/api/entries";
import type { Refusal } from "../../src/api/entries";
import type { FoundPage, LoadedEntry } from "../../src/web/entries/api";
import { reading, READS, sending, WRITES } from "../support/calls";

const TODAY = "2026-12-27";

beforeEach(() => void vi.setSystemTime("2026-12-27T03:00:00Z"));

// Not by calling the functions: only a request passes the checks in front of them, and gets a status.
const ask = ([path, init]: [string, RequestInit]) =>
  exports.default.fetch(new Request(`https://uta.test${hereAt(path)}`, init));

const functions = { fetchEntry, storeEntry, fetchDates, findEntries };

// Not the address as it is: TanStack takes the names from start.config.ts only in a build.
const hereAt = (path: string) =>
  [...READS, ...WRITES].reduce(
    (at, name) =>
      at.replace(`/api/data/${name}`, functions[name].url.replace("/api/", "/api/data/")),
    path,
  );

const version = () => crypto.randomUUID();

const save = (date: string, body: string, as: string, replaces: Array<string> = []) =>
  ask(sending("storeEntry", { date, body, version: as, replaces }));

async function answered<T>(asking: Promise<Response>): Promise<T> {
  const answer = await asking;
  if (answer.status !== 200) {
    throw new Error(`The API answered ${answer.status}`);
  }
  return (await answer.json<{ result: T }>()).result;
}

const stored = (date: string) => answered<LoadedEntry>(ask(reading("fetchEntry", date)));
const dates = (from: string, to: string) =>
  answered<Array<string>>(ask(reading("fetchDates", { from, to })));
const search = (text: string, before?: string) =>
  answered<FoundPage>(ask(sending("findEntries", { text, before })));

async function refusedBy(saving: Promise<Response>): Promise<Refusal | undefined> {
  const outcome = await answered<{ saved: boolean; refusedBy?: Refusal }>(saving);
  return outcome.saved ? undefined : outcome.refusedBy;
}

describe("saving", () => {
  it("replaces a version that the save builds on", async () => {
    const [first, second] = [version(), version()];
    expect(await refusedBy(save("2026-01-01", "one", first))).toBeUndefined();
    expect(await refusedBy(save("2026-01-01", "two\n", second, [first]))).toBeUndefined();
    expect(await stored("2026-01-01")).toMatchObject({ body: "two\n", version: second });
  });

  it("refuses a save that builds on an older version, and answers with the current entry", async () => {
    const [first, second] = [version(), version()];
    await save("2026-01-02", "one", first);
    await save("2026-01-02", "two", second, [first]);
    const refusal = await refusedBy(save("2026-01-02", "stale", version(), [first]));
    expect(refusal).toEqual({ body: "two", version: second, builtUpon: false });
    expect(await stored("2026-01-02")).toMatchObject({ body: "two", version: second });
  });

  it("refuses a first save if the date has been saved elsewhere", async () => {
    await save("2026-01-03", "one", version());
    expect(await refusedBy(save("2026-01-03", "other", version()))).toMatchObject({ body: "one" });
  });

  it("confirms the same save again", async () => {
    const only = version();
    await save("2026-01-04", "one", only);
    expect(await refusedBy(save("2026-01-04", "one", only))).toBeUndefined();
  });

  it("accepts a save that builds on one whose reply was lost", async () => {
    const [loaded, lost] = [version(), version()];
    await save("2026-01-05", "one", loaded);
    await save("2026-01-05", "two", lost, [loaded]);
    expect(await refusedBy(save("2026-01-05", "three", version(), [loaded, lost]))).toBeUndefined();
  });

  it("tells a save that was stored, and built upon since, from one that never was", async () => {
    const date = "2026-01-08";
    const [lost, second, third] = [version(), version(), version()];
    await save(date, "one", lost);
    await save(date, "one", lost);
    await save(date, "one two", second, [lost]);
    await save(date, "one two three", third, [second]);
    const current = { body: "one two three", version: third };
    expect(await refusedBy(save(date, "one", lost))).toEqual({ ...current, builtUpon: true });
    expect(await refusedBy(save(date, "one", version()))).toEqual({
      ...current,
      builtUpon: false,
    });
    expect(await stored(date)).toMatchObject(current);
  });

  it("remembers the last 1,000 versions that it replaced", async () => {
    const date = "2026-01-09";
    const versions = Array.from({ length: 1002 }, version);
    await env.DB.prepare(
      "INSERT INTO entries (date, body, version, earlier) VALUES (?1, '', ?2, ?3)",
    )
      .bind(date, versions[999], JSON.stringify(versions.slice(0, 999)))
      .run();
    await save(date, "1000", versions[1000] ?? "", versions.slice(999, 1000));
    await save(date, "1001", versions[1001] ?? "", versions.slice(1000, 1001));
    for (let again = 0; again < 3; again++) {
      await save(date, "1001", versions.at(-1) ?? "");
    }
    const builtUpon = async (as: string | undefined) =>
      (await refusedBy(save(date, "again", as ?? "")))?.builtUpon;
    expect(await builtUpon(versions[0])).toBe(false);
    expect(await builtUpon(versions[1])).toBe(true);
    expect(await builtUpon(versions[1000])).toBe(true);
  });

  it("lets one of two saves at the same time through", async () => {
    const refusals = await Promise.all([
      refusedBy(save("2026-01-06", "one", version())),
      refusedBy(save("2026-01-06", "two", version())),
    ]);
    expect(refusals.filter((refusal) => refusal === undefined)).toHaveLength(1);
  });

  it("accepts today and refuses tomorrow, with today as in Tokyo", async () => {
    vi.setSystemTime("2026-12-27T14:59:59Z");
    expect((await save(TODAY, "today", version())).status).toBe(200);
    expect((await save("2026-12-28", "x", version())).status).toBe(422);
    vi.setSystemTime("2026-12-27T15:00:00Z");
    expect((await save("2026-12-28", "x", version())).status).toBe(200);
  });

  it("refuses a body longer than it stores with 413, which the page does not take for a new version", async () => {
    const date = "2026-01-10";
    const first = version();
    await save(date, "short", first);
    const longest = "あ".repeat((MAX_BODY_BYTES - 1) / 3) + "a";
    expect((await save(date, `${longest}a`, version(), [first])).status).toBe(413);
    expect(await stored(date)).toMatchObject({ body: "short", version: first });
    expect((await save(date, longest, version(), [first])).status).toBe(200);
    expect((await stored(date)).body).toBe(longest);
  });

  it("accepts a body of that length also when JSON makes it twice as long", async () => {
    const lines = "\n".repeat(MAX_BODY_BYTES - 1) + "a";
    expect(await refusedBy(save("2026-01-11", lines, version()))).toBeUndefined();
    expect((await stored("2026-01-11")).body).toBe(lines);
  });

  it("refuses input that is not a save", async () => {
    expect((await save("2026-02-30", "x", version())).status).toBe(400);
    expect((await save("2026-01-07", "x", "not a version")).status).toBe(400);
    const noBody = { date: "2026-01-07", version: version(), replaces: [] };
    expect((await ask(sending("storeEntry", noBody))).status).toBe(400);
  });
});

describe("a blank body", () => {
  it("has no entry, but a stale page cannot bring the deleted text back", async () => {
    const [written, deleted] = [version(), version()];
    await save("2026-02-01", "to be deleted", written);
    expect(await refusedBy(save("2026-02-01", " \n　", deleted, [written]))).toBeUndefined();
    expect(await stored("2026-02-01")).toMatchObject({ body: "", version: deleted });
    expect(await dates("2026-02-01", "2026-02-01")).toEqual([]);
    expect((await search("to be deleted")).matches).toEqual([]);
    expect(
      await refusedBy(save("2026-02-01", "to be deleted!", version(), [written])),
    ).toMatchObject({ body: "" });
  });
});

describe("loading", () => {
  it("answers with today when asked for it, and with an empty body for a date never saved", async () => {
    expect(await stored("today")).toMatchObject({ date: TODAY, today: TODAY });
    expect(await stored("1999-01-01")).toEqual({
      date: "1999-01-01",
      today: TODAY,
      body: "",
      version: null,
    });
  });
});

describe("the calendar's dates", () => {
  it("are those with an entry, from the first to the last day asked for", async () => {
    for (const date of ["2026-03-01", "2026-03-15", "2026-03-31", "2026-04-01"]) {
      await save(date, "x", version());
    }
    expect(await dates("2026-03-01", "2026-03-31")).toEqual([
      "2026-03-01",
      "2026-03-15",
      "2026-03-31",
    ]);
  });
});

describe("search", () => {
  it("finds one Japanese character, English in either case, and signs with a meaning in SQL", async () => {
    await save("2026-05-01", "今日は歌を歌った。Tokyo, 100%_sure", version());
    for (const text of ["歌", "tokyo", "TOKYO", "0%_s"]) {
      expect((await search(text)).matches).toMatchObject([{ date: "2026-05-01" }]);
    }
    expect((await search("0%sure")).matches).toEqual([]);
  });

  it("shows the text around the match on one line", async () => {
    await save("2026-05-02", `${"前".repeat(100)}\n\n猫\n${"後".repeat(100)}`, version());
    const [match] = (await search("猫")).matches;
    expect(match?.snippet).toMatch(/^前+ 猫 後+$/);
    expect(match?.snippet.length).toBeLessThanOrEqual(80);
  });

  it("reaches every match in 30 years of entries, newest first, each page within a second", async () => {
    const start = Date.UTC(1990, 0, 1);
    const day = 24 * 60 * 60 * 1000;
    const days = Array.from({ length: 11_000 }, (_, index) =>
      new Date(start + index * day).toISOString().slice(0, 10),
    );
    // Not one statement for each: 11,000 prepared ones take longer than the test itself.
    await env.DB.prepare(
      `INSERT INTO entries (date, body, version, earlier)
       SELECT value, ?2 || CASE WHEN key % 100 = 0 THEN '珍しい' ELSE '' END, 'v', ?3
       FROM json_each(?1)`,
    )
      .bind(
        JSON.stringify(days),
        "日記の本文。".repeat(100),
        JSON.stringify(Array.from({ length: 100 }, version)),
      )
      .run();

    const found: Array<string> = [];
    let page: Awaited<ReturnType<typeof search>>;
    do {
      const began = performance.now();
      page = await search("珍しい", found.at(-1));
      expect(performance.now() - began).toBeLessThan(1000);
      found.push(...page.matches.map(({ date }) => date));
    } while (page.more);
    expect(found).toEqual(days.filter((_, index) => index % 100 === 0).toReversed());
  });
});

describe("requests from elsewhere", () => {
  it("are refused by every function, whether it reads or writes", async () => {
    const elsewhere: Array<Record<string, string>> = [
      {},
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "none" },
    ];
    const written = version();
    await save("2026-06-02", "secret", written);
    const args = {
      fetchEntry: "2026-06-02",
      fetchDates: { from: "2026-06-01", to: "2026-06-30" },
      storeEntry: {
        date: "2026-06-02",
        body: "overwritten",
        version: version(),
        replaces: [written],
      },
      findEntries: { text: "secret" },
    };
    for (const headers of elsewhere) {
      const calls = [
        ...READS.map((name) => reading(name, args[name], headers)),
        ...WRITES.map((name) => sending(name, args[name], headers)),
      ];
      for (const call of calls) {
        const answer = await ask(call);
        expect(`${call[0]} ${answer.status}`).toBe(`${call[0]} 403`);
        expect(await answer.text()).not.toContain("secret");
      }
    }
    expect(await stored("2026-06-02")).toMatchObject({ body: "secret" });
  });
});

describe("a tab that was opened before a deploy", () => {
  // The page reloads for 404, and its unsaved text comes back from the draft.
  it("gets 404 for a function that is gone, and for the addresses that the API had with Hono", async () => {
    const json = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
    const body = JSON.stringify({ body: "typed", version: version(), replaces: [] });
    const calls: Array<[string, RequestInit]> = [
      ["/api/data/gone", { method: "POST", headers: json, body }],
      ["/api/data/gone?args=[]", { headers: json }],
      ["/api/entries/today", { headers: json }],
      ["/api/entries/2026-06-04", { method: "PUT", headers: json, body }],
      ["/api/dates?from=2026-06-01&to=2026-06-30", { headers: json }],
      ["/api/search", { method: "POST", headers: json, body: '{"text":"x"}' }],
    ];
    for (const call of calls) {
      expect(`${call[0]} ${(await ask(call)).status}`).toBe(`${call[0]} 404`);
    }
  });
});

describe("every answer", () => {
  it("stays out of the browser's cache, also when it is an error", async () => {
    const answers = [
      await ask(reading("fetchEntry", "today")),
      await ask(reading("fetchDates", { from: "2026-01-01", to: "2026-01-31" })),
      await ask(reading("fetchEntry", "2026-02-30")),
      await ask(sending("findEntries", { text: "x" })),
      await ask(reading("fetchEntry", "today", {})),
      await ask(["/api/nothing", { headers: { "sec-fetch-site": "same-origin" } }]),
    ];
    for (const answer of answers) {
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
  });
});
