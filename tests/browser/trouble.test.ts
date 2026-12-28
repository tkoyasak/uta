import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { comeBack, leaveDraft, notice, startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

const ENTRIES = "**/api/entries/*";

describe("loading", () => {
  it("shows nothing at first, then that it is loading", async () => {
    const context = await app.device();
    await context.route(ENTRIES, () => {});
    const page = await context.newPage();
    await page.goto(app.url);
    const waiting = page.locator(".page-waiting");
    await waiting.waitFor({ state: "attached" });
    expect(await waiting.textContent()).toBe("");
    await expect.poll(() => waiting.textContent(), { timeout: 5000 }).toBe("Loading…");
    expect(await page.locator(".cm-content").count()).toBe(0);
  });

  it("says that it failed, tries again by itself, and is ready once it works", async () => {
    const context = await app.device();
    let down = true;
    await context.route(ENTRIES, (route) => (down ? route.abort() : route.continue()));
    const page = await context.newPage();
    await page.goto(app.url);
    await expect
      .poll(() => page.locator(".page-waiting").textContent())
      .toBe("Couldn’t load. Trying again…");
    expect(await page.locator(".cm-content").count()).toBe(0);
    down = false;
    await page.locator(".cm-content").waitFor({ timeout: 15_000 });
  });
});

/** The paths of the entries that pages of `context` ask for from now on. */
function counted(context: BrowserContext) {
  const gets: Array<string> = [];
  context.on("request", (request) => {
    if (request.url().includes("/api/entries/")) {
      gets.push(new URL(request.url()).pathname);
    }
  });
  return gets;
}

describe("the first load", () => {
  it("asks for the entry before the JavaScript has run", async () => {
    const context = await app.device();
    const gets = counted(context);
    await context.route("**/assets/*.js", (route) => route.abort());
    const page = await context.newPage();
    await page.goto(`${app.url}/2026-03-02`);
    await expect.poll(() => gets).toEqual(["/api/entries/2026-03-02"]);
  });

  it("asks once, and again when the page comes back to the front", async () => {
    const context = await app.device();
    const gets = counted(context);
    const page = await visit(context, app, "/2026-03-03");
    expect(gets).toHaveLength(1);
    await app.write("2026-03-03", "written since");
    await comeBack(page);
    await expect.poll(() => text(page)).toBe("written since");
    expect(gets).toHaveLength(2);
  });

  it("asks again when the user comes back from a window next to it", async () => {
    const context = await app.device();
    const gets = counted(context);
    const page = await visit(context, app, "/2026-03-07");
    await app.write("2026-03-07", "written in the other window");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
    });
    await expect.poll(() => text(page)).toBe("written in the other window");
    expect(gets).toHaveLength(2);
  });

  it("asks for nothing when the focus moves within the page", async () => {
    const context = await app.device();
    const gets = counted(context);
    const page = await visit(context, app, "/2026-03-08");
    await page.locator(".calendar-trigger").waitFor();
    await page.waitForTimeout(1100);
    await page.locator(".calendar-trigger").click();
    await page.locator(".calendar-day").first().waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+k");
    await page.locator(".palette-input").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".cm-content").click();
    expect(gets).toHaveLength(1);
  });

  it("asks again at once if the early request failed", async () => {
    const context = await app.device();
    let first = true;
    await context.route(ENTRIES, (route) => {
      const fails = first;
      first = false;
      return fails ? route.fulfill({ status: 500 }) : route.continue();
    });
    const page = await visit(context, app, "/2026-03-04");
    expect(await page.locator(".page-waiting").count()).toBe(0);
  });

  it("asks early for nothing while the device holds a draft", async () => {
    const context = await app.device();
    await leaveDraft(context, app, "2026-03-05", "draft");
    const gets = counted(context);
    await context.route("**/assets/*.js", (route) => route.abort());
    const page = await context.newPage();
    await page.goto(`${app.url}/2026-03-06`);
    await page.waitForTimeout(500);
    expect(gets).toEqual([]);
  });
});

describe("a lost connection", () => {
  it("keeps the typing, says after 30 seconds that it is not saved, and saves by itself", async () => {
    await app.write("2026-03-01", "before\n");
    const context = await app.device();
    await context.clock.install();
    let down = false;
    await context.route(ENTRIES, (route) =>
      down && route.request().method() === "PUT" ? route.abort() : route.continue(),
    );
    const page = await visit(context, app, "/2026-03-01");
    down = true;
    await page.keyboard.type("typed without a connection");
    const line = page.locator(".cm-line").first();
    const place = await line.boundingBox();

    await page.clock.runFor(20_000);
    expect(await notice(page).textContent()).toBe("");
    await page.clock.runFor(15_000);
    await expect.poll(() => notice(page).textContent()).toBe("Not saved. Retrying…");
    expect(await line.boundingBox()).toEqual(place);
    await page.keyboard.type(" and more");

    down = false;
    await expect
      .poll(async () => {
        await page.clock.runFor(5000);
        return app.body("2026-03-01");
      })
      .toBe("before\ntyped without a connection and more");
    await expect.poll(() => notice(page).textContent()).toBe("");
    expect(await text(page)).toBe("before\ntyped without a connection and more");
  });
});

describe("a draft of another date", () => {
  it("is saved while the app is open, and a conflicting one is named with a link", async () => {
    await app.write("2026-04-01", "old");
    await app.write("2026-04-02", "old");
    const context = await app.device();
    await leaveDraft(context, app, "2026-04-01", " mine");
    await leaveDraft(context, app, "2026-04-02", " mine");
    await app.write("2026-04-02", "theirs");

    const page = await visit(context, app);
    await expect.poll(() => app.body("2026-04-01")).toBe("old mine");
    const link = notice(page).getByRole("link");
    await expect.poll(() => link.textContent()).toMatch(/^Conflict on Apr 2(, 2026)?$/);
    await link.click();
    await page.waitForURL(`${app.url}/2026-04-02`);
    await expect.poll(() => text(page)).toBe("old mine");
    expect(await app.body("2026-04-02")).toBe("theirs");
  });
});

describe("formatting that fails", () => {
  it("says so for a while and leaves the text", async () => {
    await app.write("2026-05-01", "*  one");
    const context = await app.device();
    await context.clock.install();
    await context.route("**/*.wasm", (route) => route.abort());
    const page = await visit(context, app, "/2026-05-01");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => notice(page).textContent()).toBe("Couldn’t format.");
    expect(await text(page)).toBe("*  one");
    await page.clock.runFor(7000);
    await expect.poll(() => notice(page).textContent()).toBe("");
  });
});

/** Leaves a draft on each of `dates` that conflicts with the server. */
async function leaveConflicts(context: BrowserContext, dates: Array<string>) {
  for (const date of dates) {
    await app.write(date, "old");
    await leaveDraft(context, app, date, " mine");
    await app.write(date, "theirs");
  }
}

/** Opens a long date, which leaves little room beside it. */
const openLongDate = (context: BrowserContext) => visit(context, app, "/2025-09-24");

/** How each message comes up. */
const messages: Record<string, (context: BrowserContext) => Promise<Page>> = {
  async "Not saved: conflict"(context) {
    const page = await openLongDate(context);
    await app.write("2025-09-24", "theirs");
    await page.keyboard.type("mine");
    return page;
  },
  async "Not saved. Retrying…"(context) {
    await context.clock.install();
    const page = await openLongDate(context);
    await context.route(ENTRIES, (route) => route.abort());
    await page.keyboard.type("mine");
    await page.clock.runFor(35_000);
    return page;
  },
  async "Conflict on Sep 17, 2025"(context) {
    await leaveConflicts(context, ["2025-09-17"]);
    return openLongDate(context);
  },
  async "2 conflicts"(context) {
    await leaveConflicts(context, ["2025-09-10", "2025-09-17"]);
    return openLongDate(context);
  },
};

describe("a message in the header of a small phone", () => {
  for (const [message, bringUp] of Object.entries(messages)) {
    it(`fits: ${message}`, async () => {
      const page = await bringUp(await app.device({ viewport: { width: 320, height: 600 } }));
      await expect.poll(() => notice(page).textContent()).toBe(message);
      const said = await notice(page).locator("span").first().boundingBox();
      const search = await page.locator(".bar-search").boundingBox();
      expect(said!.height).toBeLessThanOrEqual(search!.height);

      // Safari can enlarge the page. Then the message takes more lines, and still moves nothing.
      await page.setViewportSize({ width: 280, height: 600 });
      await expect.poll(async () => (await notice(page).boundingBox())?.width).toBeLessThan(40);
      expect((await page.locator(".bar-search").boundingBox())?.y).toBe(search?.y);
    });
  }
});
