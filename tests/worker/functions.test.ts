import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { fetchDates, fetchEntry, findEntries, saveEntry } from "../../src/diary/diary.functions";
import { MAX_BODY_BYTES } from "../../src/diary/diary.server";
import type { SaveInput } from "../../src/diary/types";
import { answerOf, request } from "../support/calls";
import type { Name } from "../support/calls";

const TODAY = "2026-12-27";

beforeEach(() => void vi.setSystemTime("2026-12-27T03:00:00Z"));

const functions = { fetchEntry, saveEntry, fetchDates, findEntries };

const fetchFrom = (path: string, init?: RequestInit) =>
  exports.default.fetch(new Request(`https://uta.test${path}`, init));

// Not by calling the functions: only a request passes the checks in front of them, and gets a status.
function send(name: Name, data: object, headers?: Record<string, string>) {
  // Not the address of a build: TanStack makes another one under test.
  const at = functions[name].url.replace("/api/", "/api/data/");
  return fetchFrom(...request(name, data, { at, ...(headers && { headers }) }));
}

const version = () => crypto.randomUUID();
const load = async (date: string) => answerOf("fetchEntry", await send("fetchEntry", { date }));
const save = async (date: string, body: string, as: string, replaces: Array<string> = []) =>
  answerOf("saveEntry", await send("saveEntry", { date, body, version: as, replaces }));
const datesIn = async (from: string, to: string) =>
  answerOf("fetchDates", await send("fetchDates", { from, to }));
const find = async (text: string, before?: string) =>
  answerOf("findEntries", await send("findEntries", { text, before }));

describe("a save", () => {
  it("replaces the version that it builds on", async () => {
    const [first, second] = [version(), version()];
    await save("2026-01-01", "one", first);
    expect(await save("2026-01-01", "two\n", second, [first])).toEqual({ saved: true });
    expect(await load("2026-01-01")).toMatchObject({ body: "two\n", version: second });
  });

  it("that builds on an older version is refused with the current text", async () => {
    const [first, second] = [version(), version()];
    await save("2026-01-02", "one", first);
    await save("2026-01-02", "two", second, [first]);
    expect(await save("2026-01-02", "stale", version(), [first])).toEqual({
      saved: false,
      refusal: { body: "two", version: second, builtUpon: false },
    });
    expect(await load("2026-01-02")).toMatchObject({ body: "two", version: second });
  });

  it("of a new entry is refused if the date has been saved elsewhere", async () => {
    await save("2026-01-03", "one", version());
    expect(await save("2026-01-03", "other", version())).toMatchObject({ saved: false });
  });

  it("can be sent again", async () => {
    const only = version();
    await save("2026-01-04", "one", only);
    expect(await save("2026-01-04", "one", only)).toEqual({ saved: true });
  });

  it("can build on one whose reply was lost", async () => {
    const [loaded, lost] = [version(), version()];
    await save("2026-01-05", "one", loaded);
    await save("2026-01-05", "two", lost, [loaded]);
    expect(await save("2026-01-05", "three", version(), [loaded, lost])).toEqual({ saved: true });
  });

  it("that was built upon since is told from one that never arrived", async () => {
    const [arrived, second, third] = [version(), version(), version()];
    await save("2026-01-06", "one", arrived);
    await save("2026-01-06", "two", second, [arrived]);
    await save("2026-01-06", "three", third, [second]);
    const again = await save("2026-01-06", "one", arrived);
    expect(again).toMatchObject({ refusal: { body: "three", builtUpon: true } });
    const never = await save("2026-01-06", "one", version());
    expect(never).toMatchObject({ refusal: { body: "three", builtUpon: false } });
  });

  it("is known for 1000 later ones, and then forgotten", async () => {
    const [oldest, second, last] = [version(), version(), version()];
    const others = Array.from({ length: 998 }, version);
    await env.DB.prepare(
      "INSERT INTO entries (date, body, version, earlier) VALUES ('2026-01-07', 'last', ?1, ?2)",
    )
      .bind(last, JSON.stringify([oldest, second, ...others]))
      .run();
    const again = (as: string) => save("2026-01-07", "again", as);
    expect(await again(oldest)).toMatchObject({ refusal: { builtUpon: true } });
    await save("2026-01-07", "one more", version(), [last]);
    expect(await again(oldest)).toMatchObject({ refusal: { builtUpon: false } });
    expect(await again(second)).toMatchObject({ refusal: { builtUpon: true } });
  });

  it("of white space stores an empty body and keeps the version", async () => {
    const [first, blank] = [version(), version()];
    await save("2026-01-08", "one", first);
    await save("2026-01-08", " \n　", blank, [first]);
    expect(await load("2026-01-08")).toMatchObject({ body: "", version: blank });
  });

  it("may be for today in Tokyo, but not for tomorrow", async () => {
    vi.setSystemTime("2026-12-27T15:30:00Z");
    const input = { body: "one", version: version(), replaces: [] };
    expect((await send("saveEntry", { ...input, date: "2026-12-28" })).status).toBe(200);
    expect((await send("saveEntry", { ...input, date: "2026-12-29" })).status).toBe(422);
  });

  it("may have a body up to the limit, also one that is all line breaks", async () => {
    const input = { date: "2026-01-09", version: version(), replaces: [] };
    const statusFor = async (body: string) => (await send("saveEntry", { ...input, body })).status;
    const lines = `${"\n".repeat(MAX_BODY_BYTES - 1)}.`;
    expect(await statusFor(lines)).toBe(200);
    expect(await statusFor(`${lines}.`)).toBe(413);
    expect(await statusFor("あ".repeat(MAX_BODY_BYTES / 3 + 1))).toBe(413);
  });
});

describe("an entry", () => {
  it("that was never written is empty and has no version", async () => {
    expect(await load("2026-02-01")).toEqual({
      date: "2026-02-01",
      today: TODAY,
      body: "",
      version: null,
    });
  });

  it("is found under today by the day in Tokyo", async () => {
    vi.setSystemTime("2026-02-02T15:00:00Z");
    expect(await load("today")).toMatchObject({ date: "2026-02-03", today: "2026-02-03" });
    vi.setSystemTime("2026-02-02T14:59:59Z");
    expect(await load("today")).toMatchObject({ date: "2026-02-02", today: "2026-02-02" });
  });
});

describe("the dates with text", () => {
  it("are those within the range that are not empty", async () => {
    await save("2025-03-01", "one", version());
    await save("2025-03-31", "two", version());
    await save("2025-04-01", "outside", version());
    await save("2025-03-15", "", version());
    expect(await datesIn("2025-03-01", "2025-03-31")).toEqual(["2025-03-01", "2025-03-31"]);
  });
});

describe("a search", () => {
  it("finds the newest first, in either case, with the text around the match", async () => {
    await save("2024-01-01", `${"前".repeat(50)}Penguin\n\nとあるく${"後".repeat(90)}`, version());
    await save("2024-01-02", "a penguin", version());
    const { matches, more } = await find("PENGUIN");
    expect(more).toBe(false);
    expect(matches.map(({ date }) => date)).toEqual(["2024-01-02", "2024-01-01"]);
    expect(matches[1]?.snippet).toMatch(/^前{20}Penguin とあるく後+$/);
    expect(matches[1]?.snippet.length).toBeLessThanOrEqual(80);
  });

  it("takes signs that mean something in SQL as they are", async () => {
    await save("2024-02-01", "100% of it_all", version());
    await save("2024-02-02", "100 of it all", version());
    expect((await find("100%")).matches).toHaveLength(1);
    expect((await find("t_a")).matches).toHaveLength(1);
  });

  it("gives 50 at a time, and says whether there are more", async () => {
    const days = Array.from({ length: 51 }, (_, day) =>
      new Date(Date.UTC(2023, 0, day + 1)).toISOString().slice(0, 10),
    );
    await env.DB.batch(
      days.map((date) =>
        env.DB.prepare("INSERT INTO entries (date, body, version) VALUES (?1, 'かもめ', ?2)").bind(
          date,
          version(),
        ),
      ),
    );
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
  const input: SaveInput = { date: "2026-03-01", body: "", version: version(), replaces: [] };

  it.each<[string, Name, object]>([
    ["a date that is none", "fetchEntry", { date: "2026-02-30" }],
    ["a version that is no id", "saveEntry", { ...input, version: "1" }],
    ["a save without a body", "saveEntry", { ...input, body: undefined }],
    ["an empty search", "findEntries", { text: "" }],
    ["a search over 200 characters", "findEntries", { text: "a".repeat(201) }],
    ["a range without an end", "fetchDates", { from: "2026-03-01" }],
  ])("answers 400 to %s", async (_, name, data) => {
    expect((await send(name, data)).status).toBe(400);
  });

  // The statuses that tell a page from before a deploy to load itself again.
  it.each(["/api/entries/today", "/api/gone", "/api/data/gone"])(
    "answers 404 to %s, which is gone",
    async (path) => {
      expect((await fetchFrom(path)).status).toBe(404);
    },
  );

  it("refuses calls from another website", async () => {
    const foreign = { "sec-fetch-site": "cross-site", origin: "https://other.test" };
    expect((await send("saveEntry", input, foreign)).status).toBe(403);
    expect((await send("fetchEntry", { date: "2026-03-01" }, foreign)).status).toBe(403);
  });

  it("lets nothing be stored in a cache", async () => {
    const answers = [
      await send("fetchEntry", { date: "2026-03-01" }),
      await send("fetchEntry", { date: "never" }),
      await fetchFrom("/api/gone"),
    ];
    for (const { headers } of answers) {
      expect(headers.get("cache-control")).toBe("no-store");
    }
  });
});
