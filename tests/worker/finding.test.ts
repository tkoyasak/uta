import { describe, expect, it } from "vite-plus/test";
import { diaryOnNode } from "../support/sqlite";

function setUp(entries: Record<string, string>) {
  const { diary, database } = diaryOnNode();
  const insert = database.prepare("INSERT INTO entries (date, body) VALUES (?, ?)");
  for (const [date, body] of Object.entries(entries)) {
    insert.run(date, body);
  }
  return diary;
}

const search = (body: string, text: string) =>
  setUp({ "2026-01-01": body })
    .search({ text })
    .hits.map(({ snippet }) => snippet);

describe("the marked days", () => {
  it("are the ones with an entry, both ends of the range included", () => {
    const diary = setUp({
      "2026-01-31": "a",
      "2026-02-01": "b",
      "2026-02-28": "c",
      "2026-03-01": "d",
    });
    expect(diary.dates({ from: "2026-02-01", to: "2026-02-28" })).toEqual([
      "2026-02-01",
      "2026-02-28",
    ]);
  });
});

describe("the search", () => {
  it.each([
    ["one Japanese character", "今日は雨だった", "雨"],
    ["two Japanese characters", "映画を見た", "映画"],
    ["English in another case", "Lunch at Noon", "lUNCH AT"],
    ["a percent sign", "100% sure", "0%"],
    ["an underscore", "snake_case", "e_c"],
    ["a quote", "it's", "'"],
    ["a character of two UTF-16 units", "𠮷野家", "𠮷"],
  ])("finds %s", (_, body, text) => {
    expect(search(body, text)).toEqual([body]);
  });

  it.each([
    ["% as any text", "100 sure", "1%e"],
    ["_ as any character", "snake case", "e_c"],
  ])("does not read %s", (_, body, text) => {
    expect(search(body, text)).toEqual([]);
  });

  it("shows 4 characters before the match and 40 after it, on one line", () => {
    expect(search(`${"前".repeat(10)}\n𠮷${"後".repeat(50)}`, "𠮷")).toEqual([
      `…${"前".repeat(3)} 𠮷${"後".repeat(40)}…`,
    ]);
    expect(search(`1234𠮷${"後".repeat(40)}`, "𠮷")).toEqual([`1234𠮷${"後".repeat(40)}`]);
  });

  it("reaches every match, newest first", () => {
    const dates = Array.from({ length: 120 }, (_, day) =>
      new Date(Date.UTC(2020, 0, day + 1)).toISOString().slice(0, 10),
    );
    const diary = setUp(Object.fromEntries(dates.map((date) => [date, "walk"])));
    const found: Array<string> = [];
    let reply = diary.search({ text: "walk" });
    found.push(...reply.hits.map(({ date }) => date));
    while (reply.hasMore) {
      reply = diary.search({ text: "walk", before: found.at(-1) ?? "" });
      found.push(...reply.hits.map(({ date }) => date));
    }
    expect(found).toEqual(dates.toReversed());
  });

  it("says that there is no more when the last page is exactly full", () => {
    const diary = setUp(
      Object.fromEntries(
        Array.from({ length: 50 }, (_, day) => [`2026-01-${String(day + 10)}`, "walk"]),
      ),
    );
    expect(diary.search({ text: "walk" })).toMatchObject({ hasMore: false });
  });
});
