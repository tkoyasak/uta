import { env, exports } from "cloudflare:workers";
import { Hono } from "hono";
import { testClient } from "hono/testing";
import { describe, expect, it } from "vite-plus/test";
import { app, clock } from "../../src/api/app";
import { MAX_BODY_BYTES } from "../../src/api/entries";
import { dateInTokyo } from "../../src/lib/date";

const OWN_PAGE = { "sec-fetch-site": "same-origin" };

/** The tests' time, unless one passes its own: 12:00 on 2026-12-27 in Tokyo. */
const NOW = new Date("2026-12-27T03:00:00Z");
const TODAY = "2026-12-27";

/** The API through its own types, so that a change to its requests or answers fails the type check. */
const client = (now = NOW, headers: Record<string, string> = OWN_PAGE) =>
  testClient(new Hono().use(clock(() => now)).route("/", app), env, undefined, { headers }).api;

const api = client();

/** A request that the types would not allow, through the Worker's own entry. */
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

const save = (date: string, body: string, as: string, replaces: Array<string> = [], to = api) =>
  to.entries[":date"].$put({ param: { date }, json: { body, version: as, replaces } });

/** Fails the test unless the answer is a 200, whose body the types then know. */
function succeeded(status: number): asserts status is 200 {
  if (status !== 200) {
    throw new Error(`The API answered ${status}`);
  }
}

async function stored(date: string) {
  const answer = await api.entries[":date"].$get({ param: { date } });
  succeeded(answer.status);
  return answer.json();
}

async function dates(from: string, to: string) {
  const answer = await api.dates.$get({ query: { from, to } });
  succeeded(answer.status);
  return answer.json();
}

async function search(text: string, before?: string) {
  const answer = await api.search.$post({
    json: before === undefined ? { text } : { text, before },
  });
  succeeded(answer.status);
  return answer.json();
}

/** The entry that refused the save, or `undefined` if it was stored. */
async function refusedBy(saving: ReturnType<typeof save>) {
  const answer = await saving;
  return answer.status === 409 ? answer.json() : undefined;
}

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
    const answers = await Promise.all([
      save("2026-01-06", "one", version()),
      save("2026-01-06", "two", version()),
    ]);
    expect(answers.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([200, 409]);
  });

  it("accepts today and refuses tomorrow, with today as in Tokyo", async () => {
    // 23:59:59 on 2026-12-27 in Tokyo, and the next second.
    const late = client(new Date("2026-12-27T14:59:59Z"));
    const midnight = client(new Date("2026-12-27T15:00:00Z"));
    expect((await save(TODAY, "today", version(), [], late)).status).toBe(200);
    expect((await save("2026-12-28", "x", version(), [], late)).status).toBe(422);
    expect((await save("2026-12-28", "x", version(), [], midnight)).status).toBe(200);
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

describe("the Worker's own entry", () => {
  it("knows today by the real clock", async () => {
    const before = dateInTokyo(new Date());
    const answer = await call("/entries/today");
    expect(answer.status).toBe(200);
    // The day can change between the two.
    const { today } = await answer.json<{ today: string }>();
    expect([before, dateInTokyo(new Date())]).toContain(today);
  });
});

describe("requests from elsewhere", () => {
  it("are refused on every route of the API, whether it reads or writes", async () => {
    const elsewhere: Array<Record<string, string>> = [
      {},
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "none" },
    ];
    const written = version();
    await save("2026-06-02", "secret", written);
    // A save that would be stored, and a search that would find it.
    const json = { body: "overwritten", version: version(), replaces: [written], text: "secret" };
    // Every route that the app has, a new one too, and the middleware's "*" paths.
    const routes = app.routes.map(({ method, path }) => ({
      method: method === "ALL" ? "GET" : method,
      path: path.replaceAll(/:[^/]+/g, "2026-06-02").replaceAll("*", "x"),
    }));
    // The four of today at least.
    expect(routes.length).toBeGreaterThanOrEqual(4);
    for (const headers of elsewhere) {
      for (const { method, path } of routes) {
        const answer = await app.request(
          path,
          {
            method,
            headers: { ...headers, "content-type": "application/json" },
            ...(method === "GET" ? null : { body: JSON.stringify(json) }),
          },
          env,
        );
        expect(`${method} ${path} ${answer.status}`).toBe(`${method} ${path} 403`);
        expect(await answer.text()).not.toContain("secret");
      }
    }
    expect(await stored("2026-06-02")).toMatchObject({ body: "secret" });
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
