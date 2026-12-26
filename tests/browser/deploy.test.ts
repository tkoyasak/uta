import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

/** How often the page itself has been asked for, which a reload adds to. */
function countLoads(page: Page) {
  const loads = { count: 0 };
  page.on("request", (request) => {
    if (request.isNavigationRequest()) {
      loads.count++;
    }
  });
  return loads;
}

/** What Cloudflare answers for a part that a new version no longer has: the page itself. */
async function deletePart(context: BrowserContext, pattern: string, deleted: () => boolean) {
  await context.route(pattern, (route) =>
    deleted()
      ? route.fulfill({ contentType: "text/html", body: "<!doctype html>" })
      : route.continue(),
  );
}

/** Lets the page's clock run until `settled`, a second at a time, so that its requests can finish. */
async function runFor(page: Page, seconds: number) {
  for (let second = 0; second < seconds; second++) {
    await page.clock.runFor(1000).catch(() => {});
  }
}

describe("a part that is missing after a deploy", () => {
  it("reloads the page once, and not again when that did not help", async () => {
    const context = await app.device();
    await context.clock.install();
    await deletePart(context, "**/assets/CalendarPopup-*.js", () => true);
    const page = await context.newPage();
    const loads = countLoads(page);
    await page.goto(app.url);
    await page.locator(".cm-content").waitFor();
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(2);
    await page.locator(".cm-content").waitFor();
    await runFor(page, 20);
    expect(loads.count).toBe(2);
  });

  it("waits for a pause in typing, keeps what was typed, and may reload again later", async () => {
    await app.write("2026-06-01", "before\n");
    const context = await app.device();
    await context.clock.install();
    let deleted = false;
    await deletePart(context, "**/assets/tidy_markdown-*.js", () => deleted);
    const page = await context.newPage();
    const loads = countLoads(page);
    await page.goto(`${app.url}/2026-06-01`);
    await page.locator(".calendar-trigger").waitFor();
    await runFor(page, 15);

    deleted = true;
    await page.keyboard.press("ControlOrMeta+s");
    for (let word = 0; word < 6; word++) {
      await page.keyboard.type("word ");
      await runFor(page, 1);
    }
    expect(loads.count).toBe(1);
    deleted = false;
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(2);
    await page.locator(".cm-content").waitFor();
    await expect.poll(() => text(page)).toBe(`before\n${"word ".repeat(6)}`);
    await expect.poll(() => app.body("2026-06-01")).toBe(`before\n${"word ".repeat(6)}`);

    await page.locator(".calendar-trigger").waitFor();
    await runFor(page, 15);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  });

  it("does not reload while the server cannot be reached", async () => {
    const context = await app.device();
    await context.clock.install();
    let offline = false;
    await context.route(app.url + "/", (route) => (offline ? route.abort() : route.continue()));
    await deletePart(context, "**/assets/tidy_markdown-*.js", () => offline);
    const page = await visit(context, app);
    const loads = countLoads(page);
    await page.locator(".calendar-trigger").waitFor();
    offline = true;
    await page.keyboard.press("ControlOrMeta+s");
    await runFor(page, 20);
    expect(loads.count).toBe(0);
    offline = false;
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
  });
});

describe("a request that the API no longer accepts", () => {
  it("reloads the page once", async () => {
    const context = await app.device();
    await context.clock.install();
    await context.route("**/api/dates?*", (route) => route.fulfill({ status: 404, body: "" }));
    const page = await visit(context, app);
    const loads = countLoads(page);
    await page.locator(".calendar-trigger").click();
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
    await page.locator(".calendar-trigger").click();
    await runFor(page, 20);
    expect(loads.count).toBe(1);
  });
});
