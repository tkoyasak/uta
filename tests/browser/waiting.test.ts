import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Page, Route } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { anyCall } from "../support/calls";
import { startApp, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

const DATE = "2026-07-01";

interface Awaited {
  url: string;
  ask: (page: Page) => Promise<void>;
  shows: string;
}

const openCalendar = (page: Page) => page.locator(".bar-date button").click();
const openPalette = (page: Page) => page.locator(".bar-search").click();

async function search(page: Page) {
  await openPalette(page);
  await page.locator(".palette-input").fill("needle");
}

async function raiseConflict(page: Page) {
  await app.write(DATE, "a needle, elsewhere");
  await page.locator(".cm-content").click();
  await page.keyboard.type(" mine");
  await page.getByRole("alert").waitFor();
}

const FILES: Array<[string, Awaited]> = [
  [
    "the calendar",
    { url: "**/assets/CalendarPopup-*.js", ask: openCalendar, shows: ".calendar-day" },
  ],
  [
    "the calendar's styles",
    { url: "**/assets/CalendarPopup-*.css", ask: openCalendar, shows: ".calendar-day" },
  ],
  [
    "the palette",
    { url: "**/assets/CommandPalette-*.js", ask: openPalette, shows: ".palette-input" },
  ],
  [
    "the palette's styles",
    { url: "**/assets/CommandPalette-*.css", ask: openPalette, shows: ".palette-input" },
  ],
  [
    "the marks of a conflict",
    { url: "**/assets/diff-*.js", ask: raiseConflict, shows: ".conflict-differs" },
  ],
];
const ANSWERS: Array<[string, Awaited]> = [
  ["the marked days", { url: anyCall("fetchDates"), ask: openCalendar, shows: ".has-entry" }],
  ["the matches", { url: anyCall("findEntries"), ask: search, shows: ".palette-match" }],
];

async function spoiled(
  { url }: Awaited,
  times: number,
  spoil: (route: Route) => Promise<void> | void,
) {
  await app.write(DATE, "a needle");
  const context = await app.device();
  await context.clock.install();
  let asked = 0;
  await context.route(url, (route) => (asked++ < times ? spoil(route) : route.fallback()));
  // Not only `url`: without a connection, the watch for a new version gets no answer either.
  await context.route(`${app.url}/`, (route) =>
    asked > 0 && asked <= times ? route.abort() : route.fallback(),
  );
  const page = await visit(context, app, `/${DATE}`);
  let loads = 0;
  page.on("request", (request) => {
    loads += request.isNavigationRequest() ? 1 : 0;
  });
  return { page, asked: () => asked, loads: () => loads };
}

const comes = (page: Page, selector: string) =>
  expect
    .poll(async () => {
      await page.clock.runFor(1000);
      return page.locator(selector).count();
    })
    .toBeGreaterThan(0);

describe("what the page waits for after the entry", () => {
  it("is in the list above, whatever part the build has", async () => {
    const folder = path.join(
      import.meta.dirname,
      "../../.cloudflare/output/v1/workers/default/assets/assets",
    );
    // Not every script: what the UI library loads late by itself is not the page's.
    const main = (await readdir(folder)).find((name) => /entry-client-.*\.js$/.test(name))!;
    const code = await readFile(path.join(folder, main), "utf8");
    const parts = [...code.matchAll(/import\(["'`]\.\/([\w-]+?)-[\w-]{8}\.js["'`]\)/g)];
    const listed = FILES.flatMap(([, { url }]) => /assets\/(\w+)-\*\.js$/.exec(url)?.[1] ?? []);
    // Not "bmd": the user has to ask for the formatter again, as deploy.test.ts checks.
    // Not "decode": Solid loads it for an answer that JSON cannot carry, and the API gives none.
    const unlisted = ["bmd", "decode"];
    expect(new Set(parts.map(([, name]) => name))).toEqual(new Set([...listed, ...unlisted]));
  });

  it.each([...FILES, ...ANSWERS])(
    "comes by itself after %s failed three times",
    async (_, awaited) => {
      const { page, asked, loads } = await spoiled(awaited, 3, (route) => route.abort());
      await awaited.ask(page);
      await comes(page, awaited.shows);
      expect(asked()).toBe(4);
      expect(loads()).toBe(0);
    },
  );

  it.each(ANSWERS)("comes by itself when the request for %s got no answer", async (_, awaited) => {
    const { page, asked } = await spoiled(awaited, 1, () => {});
    await awaited.ask(page);
    await comes(page, awaited.shows);
    expect(asked()).toBe(2);
  });
});
