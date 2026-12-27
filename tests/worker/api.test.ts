import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { dateInTokyo } from "../../src/lib/date";

const OWN_PAGE = { "sec-fetch-site": "same-origin" };

function call(
  path: string,
  method = "GET",
  json?: unknown,
  headers: Record<string, string> = OWN_PAGE,
) {
  return exports.default.fetch(
    new Request(`https://uta.test/api${path}`, {
      method,
      headers: { ...headers, "content-type": "application/json" },
      ...(json === undefined ? null : { body: JSON.stringify(json) }),
    }),
  );
}

const version = () => crypto.randomUUID();

const save = (date: string, body: string, as: string, replaces: Array<string> = []) =>
  call(`/entries/${date}`, "PUT", { body, version: as, replaces });

const stored = async (date: string) => (await call(`/entries/${date}`)).json();

const dates = async (from: string, to: string) =>
  (await call(`/dates?from=${from}&to=${to}`)).json();

interface Found {
  matches: Array<{ date: string; snippet: string }>;
  more: boolean;
}
const search = async (text: string, before?: string): Promise<Found> =>
  (await call("/search", "POST", { text, before })).json();

describe("saving", () => {
  it("replaces a version that the save builds on", async () => {
    const [first, second] = [version(), version()];
    expect((await save("2026-01-01", "one", first)).status).toBe(200);
    expect((await save("2026-01-01", "two\n", second, [first])).status).toBe(200);
    expect(await stored("2026-01-01")).toMatchObject({ body: "two\n", version: second });
  });

  it("refuses a save that builds on an older version, and answers with the current entry", async () => {
    const [first, second] = [version(), version()];
    await save("2026-01-02", "one", first);
    await save("2026-01-02", "two", second, [first]);
    const refused = await save("2026-01-02", "stale", version(), [first]);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ body: "two", version: second, builtUpon: false });
    expect(await stored("2026-01-02")).toMatchObject({ body: "two", version: second });
  });

  it("refuses a first save if the date has been saved elsewhere", async () => {
    await save("2026-01-03", "one", version());
    expect((await save("2026-01-03", "other", version())).status).toBe(409);
  });

  it("confirms the same save again", async () => {
    const only = version();
    await save("2026-01-04", "one", only);
    expect((await save("2026-01-04", "one", only)).status).toBe(200);
  });

  it("accepts a save that builds on one whose reply was lost", async () => {
    const [loaded, lost] = [version(), version()];
    await save("2026-01-05", "one", loaded);
    await save("2026-01-05", "two", lost, [loaded]);
    expect((await save("2026-01-05", "three", version(), [loaded, lost])).status).toBe(200);
  });

  it("tells a save that was stored, and built upon since, from one that never was", async () => {
    const date = "2026-01-08";
    const [lost, second, third] = [version(), version(), version()];
    await save(date, "one", lost);
    await save(date, "one", lost);
    await save(date, "one two", second, [lost]);
    await save(date, "one two three", third, [second]);
    const current = { body: "one two three", version: third };
    expect(await (await save(date, "one", lost)).json()).toEqual({ ...current, builtUpon: true });
    expect(await (await save(date, "one", version())).json()).toEqual({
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
      (await save(date, "again", as ?? "")).json<{ builtUpon: boolean }>();
    expect(await builtUpon(versions[0])).toMatchObject({ builtUpon: false });
    expect(await builtUpon(versions[1])).toMatchObject({ builtUpon: true });
    expect(await builtUpon(versions[1000])).toMatchObject({ builtUpon: true });
  });

  it("lets one of two saves at the same time through", async () => {
    const answers = await Promise.all([
      save("2026-01-06", "one", version()),
      save("2026-01-06", "two", version()),
    ]);
    expect(answers.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([200, 409]);
  });

  it("accepts today and refuses tomorrow", async () => {
    const day = 24 * 60 * 60 * 1000;
    expect((await save(dateInTokyo(new Date()), "today", version())).status).toBe(200);
    expect((await save(dateInTokyo(new Date(Date.now() + day)), "x", version())).status).toBe(422);
  });

  it("refuses input that is not a save", async () => {
    expect((await save("2026-02-30", "x", version())).status).toBe(400);
    expect((await save("2026-01-07", "x", "not a version")).status).toBe(400);
    expect((await call("/entries/2026-01-07", "PUT", { version: version() })).status).toBe(400);
  });
});

describe("a blank body", () => {
  it("has no entry, but a stale page cannot bring the deleted text back", async () => {
    const [written, deleted] = [version(), version()];
    await save("2026-02-01", "to be deleted", written);
    expect((await save("2026-02-01", " \n　", deleted, [written])).status).toBe(200);
    expect(await stored("2026-02-01")).toMatchObject({ body: "", version: deleted });
    expect(await dates("2026-02-01", "2026-02-01")).toEqual([]);
    expect((await search("to be deleted")).matches).toEqual([]);
    expect((await save("2026-02-01", "to be deleted!", version(), [written])).status).toBe(409);
  });
});

describe("loading", () => {
  it("answers with today when asked for it, and with an empty body for a date never saved", async () => {
    const today = dateInTokyo(new Date());
    expect(await stored("today")).toMatchObject({ date: today, today });
    expect(await stored("1999-01-01")).toEqual({
      date: "1999-01-01",
      today,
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
    // One statement for all: 11,000 prepared ones take longer than the test itself.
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
    let page: Found;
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
  it("are refused, whether they read or write", async () => {
    const elsewhere: Array<Record<string, string>> = [
      {},
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "none" },
    ];
    for (const headers of elsewhere) {
      expect((await call("/entries/today", "GET", undefined, headers)).status).toBe(403);
      const written = { body: "x", version: version(), replaces: [] };
      expect((await call("/entries/2026-06-01", "PUT", written, headers)).status).toBe(403);
    }
    expect(await stored("2026-06-01")).toMatchObject({ version: null });
  });
});

describe("every answer", () => {
  it("stays out of the browser's cache, also when it is an error", async () => {
    const answers = [
      await call("/entries/today"),
      await call("/dates?from=2026-01-01&to=2026-01-31"),
      await call("/entries/2026-02-30"),
      await call("/search", "POST", { text: "x" }),
      await call("/entries/today", "GET", undefined, {}),
      await call("/nothing"),
    ];
    for (const answer of answers) {
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
  });
});
