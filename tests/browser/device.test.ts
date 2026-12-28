import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { reading } from "../support/calls";
import { cutOff, startApp, text, visit } from "./app";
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
      const [at, init] = reading("fetchEntry", ["2026-01-06"], headers);
      const read = await fetch(app.url + at, init);
      expect(read.status).toBe(403);
      expect(await read.text()).not.toContain("private");
    }
    expect((await app.read("2026-01-06")).body).toBe("private");
  });
});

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
