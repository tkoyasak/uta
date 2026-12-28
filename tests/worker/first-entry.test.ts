import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { storeEntry } from "../../src/api/functions";
import { loadEntry } from "../../src/web/entries/api";
import { askForFirstEntry } from "../../src/web/first-entry";
import { sending } from "../support/calls";

const DATE = "2026-01-01";

const ask = (path: string, init: RequestInit) =>
  exports.default.fetch(new Request(`https://uta.test${path}`, init));

async function store(body: string, version: string, replaces: Array<string>) {
  const [, init] = sending("storeEntry", { date: DATE, body, version, replaces });
  const answer = await ask(storeEntry.url, init);
  expect(answer.status).toBe(200);
}

it("takes the entry from the early request, whose address no type checks", async () => {
  const early = crypto.randomUUID();
  await store("early", early, []);
  const url = /fetch\("([^"]+)"/.exec(askForFirstEntry)?.[1] ?? "";
  const answer = await ask(url.replace("DATE", DATE), {
    headers: { "sec-fetch-site": "same-origin" },
  });
  expect(answer.status).toBe(200);
  globalThis.firstEntry = { date: DATE, answer: Promise.resolve(answer) };
  // Stored since, so that asking again in place of taking the answer shows.
  await store("late", crypto.randomUUID(), [early]);
  expect(await loadEntry(DATE)).toMatchObject({ date: DATE, body: "early", version: early });
});
