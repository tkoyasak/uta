import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { cutOff, leaveDraft, startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

const stored = (page: Page) =>
  page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    caches: await caches.keys(),
    workers: (await navigator.serviceWorker.getRegistrations()).length,
  }));

describe("what the device keeps", () => {
  it("is nothing but the drafts of unsaved text", async () => {
    await app.write("2026-01-05", "diary text");
    const context = await app.device();
    const page = await visit(context, app, "/2026-01-05");
    await page.locator(".calendar-trigger").click();
    await page.locator(".calendar-day.has-entry").first().waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("diary");
    await page.locator(".palette-match").first().waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    expect(await stored(page)).toEqual({ local: [], session: [], caches: [], workers: 0 });

    await cutOff(page);
    await page.locator(".cm-content").focus();
    await page.keyboard.type("x");
    expect((await stored(page)).local).toEqual(["uta:draft:2026-01-05"]);
  });
});

describe("the API", () => {
  it("refuses a request that the page itself did not make", async () => {
    await app.write("2026-01-06", "private");
    for (const headers of [{}, { "sec-fetch-site": "cross-site" }]) {
      const read = await fetch(`${app.url}/api/entries/2026-01-06`, { headers });
      expect(read.status).toBe(403);
      expect(await read.text()).not.toContain("private");
    }
    expect((await app.read("2026-01-06")).body).toBe("private");
  });
});

/** The app before this one answered every opening with the page that it had stored. */
const OLD_WORKER = `
  addEventListener("install", (event) => event.waitUntil(caches.open("old-app").then((cache) =>
    cache.put("/", new Response("<h1>old app</h1>", { headers: { "content-type": "text/html" } })))));
  addEventListener("activate", (event) => event.waitUntil(clients.claim()));
  addEventListener("fetch", (event) => {
    if (event.request.mode === "navigate") event.respondWith(caches.match("/"));
  });
`;

describe("a device with the old app's Service Worker", () => {
  it("gets the new app, and the worker and its caches are gone", async () => {
    const context = await app.device();
    await context.route("**/sw.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: OLD_WORKER }),
    );
    const page = await context.newPage();
    await page.goto(app.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.goto(app.url);
    expect(await page.locator("h1").textContent()).toBe("old app");

    await context.unrouteAll();
    await page.goto(app.url);
    await page.locator(".cm-content").waitFor({ timeout: 20_000 });
    await expect.poll(() => stored(page)).toMatchObject({ caches: [], workers: 0 });
  });
});

describe("a device with unsaved text of the old app", () => {
  it("forgets it, and keeps the drafts of this one", async () => {
    const context = await app.device();
    await leaveDraft(context, app, "2026-01-10", "draft");
    await context.addInitScript(() => {
      localStorage.setItem("uta:unsent:2026-01-01", "old diary text");
      localStorage.setItem("uta:unsent:2026-01-02", "old diary text");
    });
    await context.route("**/api/**", (route) => route.abort());
    const page = await context.newPage();
    await page.goto(app.url);
    await page.locator(".page-waiting").waitFor({ state: "attached" });
    expect((await stored(page)).local).toEqual(["uta:draft:2026-01-10"]);
  });
});

/** A device whose browser lacks `what`, or refuses it. */
async function without(what: "storage" | "refused storage"): Promise<BrowserContext> {
  const context = await app.device();
  await context.addInitScript((missing) => {
    Object.defineProperty(window, "localStorage", {
      get() {
        if (missing === "refused storage") {
          throw new DOMException("Denied", "SecurityError");
        }
        return undefined;
      },
    });
  }, what);
  return context;
}

describe("a browser without storage for drafts", () => {
  for (const [name, what, date] of [
    ["no storage", "storage", "2026-01-07"],
    ["storage that throws", "refused storage", "2026-01-08"],
  ] as const) {
    it(`still edits and saves with ${name}`, async () => {
      await app.write(date, "base");
      const context = await without(what);
      const errors: Array<string> = [];
      const page = await visit(context, app, `/${date}`);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.keyboard.type(" and more");
      await expect.poll(() => app.body(date)).toBe("base and more");
      await page.reload();
      await expect.poll(() => text(page)).toBe("base and more");
      expect(errors).toEqual([]);
    });
  }
});
