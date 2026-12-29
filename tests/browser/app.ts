import { createTestServer } from "@cloudflare/test-server";
import { chromium } from "playwright-core";
import type { BrowserContext, BrowserContextOptions, Page, Route } from "playwright-core";
import { afterAll, beforeAll } from "vite-plus/test";
import { answerOf, request } from "../support/calls";
import type { Name } from "../support/calls";

// The build behind a server of its own, with an empty diary.
async function start() {
  // Not reset after each test, as its guide does: the tests of a file run at the same time.
  const server = createTestServer({ workers: [{ projectDir: "./" }] });
  const { url } = await server.listen();
  await server.getWorker().applyD1Migrations("DB");
  const browser = await chromium.launch({ channel: "chrome" });
  return {
    url: url.origin,
    browser,
    async stop() {
      await browser.close();
      await server.close();
    },
  };
}

export function useApp() {
  let running: Awaited<ReturnType<typeof start>>;
  beforeAll(async () => {
    running = await start();
  });
  afterAll(() => running.stop());

  async function call<N extends Name>(name: N, data: object) {
    const [at, init] = request(name, data);
    return answerOf(name, await fetch(running.url + at, init));
  }

  return {
    get url() {
      return running.url;
    },
    body: async (date: string) => (await call("fetchEntry", { date })).body,
    // As another device does.
    async write(date: string, body: string) {
      const { date: day, version } = await call("fetchEntry", { date });
      const replaces = version === null ? [] : [version];
      const save = { date: day, body, version: crypto.randomUUID(), replaces };
      const { saved } = await call("saveEntry", save);
      if (!saved) {
        throw new Error("The page was faster");
      }
    },
    async device(options: BrowserContextOptions = {}) {
      const context = await running.browser.newContext({
        baseURL: running.url,
        viewport: { width: 1200, height: 800 },
        ...options,
      });
      context.setDefaultTimeout(10_000);
      return context;
    },
  };
}

export type App = ReturnType<typeof useApp>;

export const LOADS = "**/_serverFn/data/fetchEntry*";
export const SAVES = "**/_serverFn/data/saveEntry";
export const ALL = "**/_serverFn/data/*";

export const editor = (page: Page) => page.locator(".cm-content");
export const notice = (page: Page) => page.locator(".bar-notice");
export const dateButton = (page: Page) => page.locator(".calendar-trigger");
export const searchField = (page: Page) => page.locator(".search-input");

export async function visit(context: BrowserContext, at = "/") {
  const page = await context.newPage();
  await page.goto(at);
  await editor(page).waitFor();
  return page;
}

// Not `textContent` of the editor: it has no line breaks.
export const text = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".cm-line"), (line) => line.textContent).join("\n"),
  );

export const focused = (page: Page) => page.evaluate(() => document.activeElement?.className ?? "");

// Not by a route or the offline mode: both let the save of a closing page through.
export const cutOff = (page: Page) =>
  page.evaluate(() => {
    window.fetch = () => Promise.reject(new TypeError("Cut off"));
  });

export async function leaveDraft(context: BrowserContext, date: string, typed: string) {
  const page = await visit(context, `/${date}`);
  await cutOff(page);
  await page.keyboard.type(typed);
  await page.close();
}

export const comeBack = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
  });

export async function loseReply(route: Route) {
  // Not left to Chrome: it adds `sec-fetch-site` only after the interception.
  await route.fetch({ headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" } });
  await route.abort();
}

// The conversion of an input method, step by step.
export async function converter(page: Page) {
  const session = await page.context().newCDPSession(page);
  return {
    show: (shown: string) =>
      session.send("Input.imeSetComposition", {
        text: shown,
        selectionStart: shown.length,
        selectionEnd: shown.length,
      }),
    accept: (accepted: string) => session.send("Input.insertText", { text: accepted }),
  };
}
