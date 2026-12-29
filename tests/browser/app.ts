import { createTestServer } from "@cloudflare/test-server";
import type { TestServer } from "@cloudflare/test-server";
import { test as base } from "@playwright/test";
import type { BrowserContext, Page, Route } from "@playwright/test";
import { answerOf, request } from "../support/calls";
import type { Name } from "../support/calls";

export { expect } from "@playwright/test";

interface App {
  body(date: string): Promise<string>;
  // As another device does.
  write(date: string, body: string): Promise<void>;
}

export const test = base.extend<{ app: App }, { server: TestServer }>({
  // The build behind a server of its own.
  server: [
    async ({}, use) => {
      const server = createTestServer({ workers: [{ projectDir: "./" }] });
      await server.listen();
      await server.getWorker().applyD1Migrations("DB");
      await use(server);
      await server.close();
    },
    { scope: "worker" },
  ],

  baseURL: async ({ server }, use) => {
    const { url } = await server.listen();
    await use(url.origin);
  },

  app: [
    async ({ server }, use, testInfo) => {
      // Not `server.reset()`: it takes a second, and there is no other state than this table.
      const { DB } = await server.getWorker().getEnv<{ DB: D1Database }>();
      await DB.prepare("DELETE FROM entries").run();

      const { url } = await server.listen();
      async function call<N extends Name>(name: N, data: object) {
        const [at, init] = request(name, data);
        return answerOf(name, await fetch(new URL(at, url), init));
      }

      await use({
        body: async (date) => (await call("fetchEntry", { date })).body,
        async write(date, body) {
          const { date: day, version } = await call("fetchEntry", { date });
          const replaces = version === null ? [] : [version];
          const save = { date: day, body, version: crypto.randomUUID(), replaces };
          const { saved } = await call("saveEntry", save);
          if (!saved) {
            throw new Error("The page was faster");
          }
        },
      });

      if (testInfo.status !== testInfo.expectedStatus) {
        server.debug();
      }
    },
    { auto: true },
  ],
});

export const LOADS = "**/_serverFn/data/fetchEntry*";
export const SAVES = "**/_serverFn/data/saveEntry";
export const ALL = "**/_serverFn/data/*";

export const editor = (page: Page) => page.getByRole("textbox", { name: "Entry" });
export const notice = (page: Page) => page.getByRole("banner").getByRole("status");
export const waiting = (page: Page) => page.getByRole("main").getByRole("status");
export const dateButton = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: /^\d{4}-\d{2}-\d{2} \w{3}$/ });
export const searchButton = (page: Page) => page.getByRole("button", { name: "Search" });
export const searchField = (page: Page) => page.getByRole("combobox", { name: /^Search entries/ });
export const conflictNote = (page: Page) => page.getByRole("alert");

const longDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });

export const day = (page: Page, date: string) =>
  page.getByRole("gridcell", { name: longDate.format(new Date(date)) });
export const daysWithEntry = (page: Page) =>
  page.getByRole("gridcell", { description: "Has an entry" });

export async function visit(page: Page, at = "/") {
  await page.goto(at);
  await editor(page).waitFor();
}

// Not `toHaveText` on the editor: it takes a line break, and any other white space, for one space.
export const text = (page: Page) =>
  page.locator(".cm-line").evaluateAll((lines) => lines.map((line) => line.textContent).join("\n"));

export function requestsTo(from: BrowserContext | Page, name: Name) {
  const requests: Array<string> = [];
  from.on("request", (sent) => {
    if (sent.url().includes(`/${name}`)) {
      requests.push(sent.postData() ?? sent.url());
    }
  });
  return requests;
}

// Not by a route or the offline mode: both let the save of a closing page through.
export const cutOff = (page: Page) =>
  page.evaluate(() => {
    window.fetch = () => Promise.reject(new TypeError("Cut off"));
  });

export async function leaveDraft(context: BrowserContext, date: string, typed: string) {
  const page = await context.newPage();
  await visit(page, `/${date}`);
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
