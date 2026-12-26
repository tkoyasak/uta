import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import type { BrowserContext, BrowserContextOptions, Page, Route } from "playwright-core";
import { expect } from "vite-plus/test";

const ROOT = path.join(import.meta.dirname, "../..");
const bin = (name: string) => path.join(ROOT, "node_modules/.bin", name);

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((listening) => {
    server.listen(0, listening);
  });
  const address = server.address();
  server.close();
  if (address === null || typeof address === "string") {
    throw new Error("No free port");
  }
  return address.port;
}

async function migrate(state: string) {
  const scripts: unknown = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  const database = /d1 migrations apply (\S+)/.exec(JSON.stringify(scripts))?.[1];
  if (database === undefined) {
    throw new Error("package.json names no database");
  }
  await promisify(execFile)(
    bin("cf"),
    ["d1", "migrations", "apply", database, "--local", "--persist-to", state],
    { cwd: ROOT },
  );
}

async function answers(url: string, log: () => string) {
  let last: unknown;
  for (let attempt = 0; attempt < 300; attempt++) {
    const response = await fetch(url).catch((error: unknown) => {
      last = error instanceof Error ? error.cause : error;
    });
    last = response?.status ?? last;
    if (response?.ok) {
      return;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }
  throw new Error(`The preview server did not start (${String(last)}):\n${log().slice(-600)}`);
}

/** Serves the built app with its own empty diary, and drives Chrome against it. */
export async function startApp() {
  const state = await mkdtemp(path.join(tmpdir(), "uta-browser-"));
  let server: ChildProcess | undefined;
  const kill = () => {
    if (server?.pid !== undefined && server.exitCode === null) {
      process.kill(-server.pid);
      server = undefined;
    }
  };
  const clean = async () => {
    kill();
    await rm(state, { recursive: true, force: true, maxRetries: 5 });
  };

  try {
    await migrate(state);
    const port = await freePort();
    // In a group of its own, so that the processes it starts are stopped with it.
    server = spawn(bin("vp"), ["preview", "--port", `${port}`, "--strictPort", "--bypass-lock"], {
      cwd: ROOT,
      env: { ...process.env, DIARY_STATE: state },
      detached: true,
    });
    let log = "";
    for (const stream of [server.stdout, server.stderr]) {
      stream?.on("data", (chunk: Buffer) => {
        log = `${log}${chunk.toString()}`.slice(-4000);
      });
    }
    process.once("exit", kill);
    const url = `http://localhost:${port}`;
    await answers(url, () => log);
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    const contexts: Array<BrowserContext> = [];

    const api = (at: string, init: RequestInit = {}) =>
      fetch(`${url}/api${at}`, {
        ...init,
        headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" },
      });
    const read = async (date: string) => {
      const response = await api(`/entries/${date}`);
      return response.json<{ date: string; body: string; version: string | null }>();
    };

    /** A browser of its own, with empty storage. */
    async function device(options: BrowserContextOptions = {}) {
      const context = await browser.newContext({
        viewport: { width: 1200, height: 800 },
        serviceWorkers: "allow",
        ...options,
      });
      context.setDefaultTimeout(10_000);
      contexts.push(context);
      return context;
    }

    return {
      url,
      device,
      api,
      read,
      /** The body of `date` in the diary. */
      body: async (date: string) => (await read(date)).body,
      /** Saves `body`, as another device would. */
      async write(date: string, body: string) {
        const { date: day, version } = await read(date);
        const response = await api(`/entries/${day}`, {
          method: "PUT",
          body: JSON.stringify({
            body,
            version: crypto.randomUUID(),
            replaces: version === null ? [] : [version],
          }),
        });
        expect(response.status).toBe(200);
      },
      async closeDevices() {
        await Promise.all(contexts.splice(0).map((context) => context.close()));
      },
      async stop() {
        await browser.close();
        await clean();
      },
    };
  } catch (error) {
    await clean();
    throw error;
  }
}

export type App = Awaited<ReturnType<typeof startApp>>;

/** Opens `at` in `context` and waits until the editor is there. */
export async function visit(context: BrowserContext, app: App, at = "/") {
  const page = await context.newPage();
  await page.goto(app.url + at);
  await page.locator(".cm-content").waitFor();
  return page;
}

/** What the editor holds, line breaks included. */
export const text = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".cm-line"), (line) => line.textContent).join("\n"),
  );

/** The part of the header that holds messages. */
export const notice = (page: Page) => page.locator(".bar-notice");

export const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute("class") ?? "");

/**
 * From now on nothing that `page` sends arrives, the save of a closing page included, which route
 * interception and offline mode both let through.
 */
export const cutOff = (page: Page) =>
  page.evaluate(() => {
    window.fetch = () => Promise.reject(new TypeError("Cut off"));
  });

/** A draft of `date` that no page holds: `typed` at its end never reached the server. */
export async function leaveDraft(context: BrowserContext, app: App, date: string, typed: string) {
  const page = await visit(context, app, `/${date}`);
  await cutOff(page);
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(typed);
  await page.close();
}

/** What a page hears when the user goes to another tab and back, in the order of Chrome. */
export const comeBack = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });

/** Lets a save reach the server, and loses the reply. */
export async function loseReply(route: Route) {
  // Chrome adds `sec-fetch-site` after interception, so the copy that goes on has to carry it.
  await route.fetch({
    headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" },
  });
  await route.abort();
}
