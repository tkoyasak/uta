import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import type { BrowserContext, BrowserContextOptions, Page, Route } from "playwright-core";
import { afterAll, beforeAll } from "vite-plus/test";
import { answerOf, request } from "../support/calls";
import type { Name } from "../support/calls";

const ROOT = path.join(import.meta.dirname, "../..");
const command = (name: string) => path.join(ROOT, "node_modules/.bin", name);

async function freePort(): Promise<number> {
  const server = createServer();
  const { promise, resolve } = Promise.withResolvers<void>();
  server.listen(0, resolve);
  await promise;
  const address = server.address();
  server.close();
  if (address === null || typeof address === "string") {
    throw new Error("No free port");
  }
  return address.port;
}

async function migrate(state: string) {
  // The script of `vpr dev`, with another place for the data.
  const manifest = await readFile(path.join(ROOT, "package.json"), "utf8");
  const [, script = ""] = /"migrate:local": "cf (.+)"/.exec(manifest) ?? [];
  await promisify(execFile)(command("cf"), [...script.split(" "), "--persist-to", state], {
    cwd: ROOT,
  });
}

// The build behind a server of its own, with an empty diary.
async function start() {
  const state = await mkdtemp(path.join(tmpdir(), "uta-"));
  await migrate(state);
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const server = spawn(
    command("vp"),
    ["preview", "--port", `${port}`, "--strictPort", "--bypass-lock"],
    // Not in our group: the processes that it starts have to stop with it.
    { cwd: ROOT, env: { ...process.env, DIARY_STATE: state }, detached: true, stdio: "ignore" },
  );
  const stopServer = () => {
    if (server.pid !== undefined && server.exitCode === null) {
      process.kill(-server.pid);
    }
  };
  process.once("exit", stopServer);
  for (let tries = 0; !(await fetch(url).catch(() => undefined))?.ok; tries++) {
    if (tries === 300) {
      stopServer();
      throw new Error("The server did not start. Is there a build?");
    }
    await sleep(100);
  }
  const browser = await chromium.launch({ channel: "chrome" });
  return {
    url,
    browser,
    async stop() {
      await browser.close();
      process.off("exit", stopServer);
      stopServer();
      await rm(state, { recursive: true, force: true, maxRetries: 5 });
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
