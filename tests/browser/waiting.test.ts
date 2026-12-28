import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Page, Route } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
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
  /** The request that goes wrong. */
  url: string;
  /** What the user does to see it. */
  ask: (page: Page) => Promise<void>;
  /** What is there once it has come. */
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

/** Whatever the page asks for after the entry. Add what is new here. */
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
  ["the marked days", { url: "**/api/dates?*", ask: openCalendar, shows: ".has-entry" }],
  ["the matches", { url: "**/api/search", ask: search, shows: ".palette-match" }],
];

/** Opens the page, in which `spoil` gets the first `times` requests for `url`. */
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
  // Without a connection, the watch for a new version gets no answer either.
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

/** Lets the page's clock run until `selector` is there. */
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
    // The page's own script. What the UI library loads late by itself is not looked at.
    const main = (await readdir(folder)).find((name) => /^index-.*\.js$/.test(name))!;
    const code = await readFile(path.join(folder, main), "utf8");
    const parts = [...code.matchAll(/import\(["'`]\.\/([\w-]+?)-[\w-]{8}\.js["'`]\)/g)];
    const listed = FILES.flatMap(([, { url }]) => /assets\/(\w+)-\*\.js$/.exec(url)?.[1] ?? []);
    // The user has to ask for the formatter again: deploy.test.ts.
    expect(new Set(parts.map(([, name]) => name))).toEqual(new Set([...listed, "bmd"]));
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
