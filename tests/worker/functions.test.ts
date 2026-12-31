import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { findDates } from "../../src/calendar/calendar.functions";
import { NOTHING } from "../../src/saving/text";
import type { Text, Version } from "../../src/saving/text";
import { loadText, saveText } from "../../src/saving/text.functions";
import { MAX_BODY_BYTES } from "../../src/saving/text.server";
import { findEntries } from "../../src/search/search.functions";
import { answerOf, request } from "../support/calls";
import type { Name } from "../support/calls";

beforeEach(async () => {
  vi.setSystemTime("2026-12-27T03:00:00Z");
  await env.DB.prepare("DELETE FROM entries").run();
});

const functions = { loadText, saveText, findDates, findEntries };

const fetchFrom = (path: string, init?: RequestInit) =>
  exports.default.fetch(new Request(`https://uta.test${path}`, init));

// Not by calling the functions: only a request passes the checks in front of them.
function send(name: Name, data: object, headers?: Record<string, string>) {
  // Not the address of a build: TanStack makes another one under test.
  const at = functions[name].url.replace("/_serverFn/", "/_serverFn/data/");
  return fetchFrom(...request(name, data, { at, ...(headers && { headers }) }));
}

const [phone, mac] = [crypto.randomUUID(), crypto.randomUUID()];

const load = async (date: string) => answerOf("loadText", await send("loadText", { date }));
const save = async (date: string, body: string, version: Version = { [phone]: 1 }) =>
  answerOf("saveText", await send("saveText", { date, text: { body, version } }));
const datesIn = async (month: string) => answerOf("findDates", await send("findDates", { month }));
const find = async (text: string, before?: string) =>
  answerOf("findEntries", await send("findEntries", { text, before }));

describe("a save", () => {
  it("replaces a text whose changes are all in the new one", async () => {
    await save("2026-01-01", "one", { [phone]: 1 });
    const next: Text = { body: "two\n", version: { [phone]: 1, [mac]: 1 } };
    expect(await save("2026-01-01", next.body, next.version)).toEqual(next);
    expect(await load("2026-01-01")).toEqual(next);
  });

  it.each<[string, Version]>([
    ["an older change of the same writer", { [phone]: 1 }],
    ["only a change of another writer", { [mac]: 1 }],
    ["a new change, but not the last of the other writer", { [phone]: 1, [mac]: 1 }],
  ])("with %s is answered with the text that is there, and changes nothing", async (_, version) => {
    const there: Text = { body: "two", version: { [phone]: 2 } };
    await save("2026-01-02", there.body, there.version);
    expect(await save("2026-01-02", "other", version)).toEqual(there);
    expect(await load("2026-01-02")).toEqual(there);
  });

  it("can be sent again", async () => {
    const first = await save("2026-01-04", "one");
    expect(await save("2026-01-04", "one")).toEqual(first);
  });

  it("of white space stores an empty body and keeps the version", async () => {
    await save("2026-01-08", "one", { [phone]: 1 });
    await save("2026-01-08", " \n　", { [phone]: 2 });
    expect(await load("2026-01-08")).toEqual({ body: "", version: { [phone]: 2 } });
  });

  it("may be for today in Tokyo, but not for tomorrow", async () => {
    vi.setSystemTime("2026-12-27T15:30:00Z");
    expect(await save("2026-12-28", "today")).toMatchObject({ body: "today" });
    await expect(save("2026-12-29", "tomorrow")).rejects.toThrow();
    vi.setSystemTime("2026-12-28T15:30:00Z");
    expect(await load("2026-12-29")).toEqual(NOTHING);
  });

  it("may have a body up to the limit, also one that is all line breaks", async () => {
    const lines = `${"\n".repeat(MAX_BODY_BYTES - 1)}.`;
    expect((await save("2026-01-09", lines)).body).toHaveLength(MAX_BODY_BYTES);
    await expect(save("2026-01-10", `${lines}.`)).rejects.toThrow();
    await expect(save("2026-01-10", "あ".repeat(MAX_BODY_BYTES / 3 + 1))).rejects.toThrow();
    expect(await load("2026-01-10")).toEqual(NOTHING);
  });
});

describe("a date that was never saved", () => {
  it("has an empty text without changes", async () => {
    expect(await load("2026-02-01")).toEqual({ body: "", version: {} });
  });
});

describe("the dates with text", () => {
  it("are those of the month that are not empty", async () => {
    await save("2025-03-01", "one");
    await save("2025-03-31", "two");
    await save("2025-04-01", "outside");
    await save("2025-03-15", "");
    expect(await datesIn("2025-03")).toEqual(["2025-03-01", "2025-03-31"]);
  });
});

describe("a search", () => {
  it("finds the newest first, in either case, with the text around the match", async () => {
    await save("2024-01-01", `${"前".repeat(50)}Penguin\n\nとあるく${"後".repeat(90)}`);
    await save("2024-01-02", "a penguin");
    const { matches, more } = await find("PENGUIN");
    expect(more).toBe(false);
    expect(matches.map(({ date }) => date)).toEqual(["2024-01-02", "2024-01-01"]);
    // Of 80 characters, two are the line breaks that became one space.
    expect(matches[1]?.snippet).toMatch(/^前{20}Penguin とあるく後{47}$/);
  });

  it("finds a single Japanese character", async () => {
    await save("2024-03-01", "今日は雨だった");
    await save("2024-03-02", "今日は晴れた");
    expect(await find("雨")).toEqual({
      matches: [{ date: "2024-03-01", snippet: "今日は雨だった" }],
      more: false,
    });
  });

  it("takes signs that mean something in SQL as they are", async () => {
    await save("2024-02-01", "100% of it_all");
    await save("2024-02-02", "100 of it all");
    expect((await find("100%")).matches).toHaveLength(1);
    expect((await find("t_a")).matches).toHaveLength(1);
  });

  it("gives 50 at a time, and says whether there are more", async () => {
    const days = Array.from({ length: 51 }, (_, day) =>
      Temporal.PlainDate.from("2023-01-01").add({ days: day }).toString(),
    );
    const put = env.DB.prepare(
      "INSERT INTO entries (date, body, version) VALUES (?1, 'かもめ', '{}')",
    );
    await env.DB.batch(days.map((date) => put.bind(date)));
    const first = await find("かもめ");
    expect(first).toMatchObject({ more: true });
    expect(first.matches).toHaveLength(50);
    expect(await find("かもめ", first.matches.at(-1)?.date)).toEqual({
      matches: [{ date: "2023-01-01", snippet: "かもめ" }],
      more: false,
    });
  });
});

describe("the server", () => {
  const text: Text = { body: "text", version: { [phone]: 1 } };

  it.each<[string, Name, object]>([
    ["a date that is none", "loadText", { date: "2026-02-30" }],
    [
      "a writer that is no id",
      "saveText",
      { date: "2026-03-01", text: { ...text, version: { phone: 1 } } },
    ],
    [
      "a change without a number",
      "saveText",
      { date: "2026-03-01", text: { ...text, version: { [phone]: 0 } } },
    ],
    ["a save without a body", "saveText", { date: "2026-03-01", text: { version: text.version } }],
    ["an empty search", "findEntries", { text: "" }],
    ["a search over 200 characters", "findEntries", { text: "a".repeat(201) }],
    ["a month that is none", "findDates", { month: "2026-03-01" }],
  ])("refuses %s", async (_, name, data) => {
    await expect(send(name, data).then((answer) => answerOf(name, answer))).rejects.toThrow();
  });

  it("refuses calls from another website", async () => {
    const foreign = { "sec-fetch-site": "cross-site", origin: "https://other.test" };
    for (const [name, data] of [
      ["saveText", { date: "2026-03-01", text }],
      ["loadText", { date: "2026-03-01" }],
    ] as const) {
      const answer = await send(name, data, foreign);
      await answer.text();
      expect(answer.status).toBe(403);
    }
    expect(await load("2026-03-01")).toEqual(NOTHING);
  });

  it("names its build in each answer, and lets no cache store it", async () => {
    const foreign = { "sec-fetch-site": "cross-site" };
    const answers = [
      await send("loadText", { date: "2026-03-01" }),
      await send("loadText", { date: "never" }),
      await send("loadText", { date: "2026-03-01" }, foreign),
      await fetchFrom("/_serverFn/data/gone"),
    ];
    for (const answer of answers) {
      await answer.text();
      expect(answer.headers.get("uta-build")).toBe("a build");
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
  });

  // The status that tells a page from before `uta-build` to load itself again.
  it.each(["fetchEntry", "saveEntry", "fetchDates"])("answers 404 to %s", async (name) => {
    const answer = await fetchFrom(`/_serverFn/data/${name}`);
    expect(answer.status).toBe(404);
  });
});
