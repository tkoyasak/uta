import type { BrowserContext, Page } from "playwright-core";
import { describe, it } from "vite-plus/test";
import type { ExpectStatic } from "vite-plus/test";
import {
  ALL,
  LOADS,
  SAVES,
  comeBack,
  cutOff,
  dateButton,
  editor,
  leaveDraft,
  notice,
  searchField,
  text,
  useApp,
  visit,
} from "./app";

const app = useApp();

function countLoads(context: BrowserContext) {
  const loads: Array<string> = [];
  context.on("request", (request) => {
    if (request.url().includes("/fetchEntry")) {
      loads.push(request.url());
    }
  });
  return loads;
}

function countVisits(page: Page) {
  const visits: Array<string> = [];
  page.on("framenavigated", (frame) => visits.push(frame.url()));
  return visits;
}

describe("the first page", () => {
  it("holds nothing of the diary, and no preload that WebKit could keep as failed", async ({
    expect,
  }) => {
    await app.write("today", "private");
    const shell = await (await fetch(app.url)).text();
    expect(shell).not.toContain("private");
    expect(shell).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(shell).not.toContain("modulepreload");
  });

  it("says that it is loading, and that it failed, until the entry is there", async ({
    expect,
  }) => {
    const context = await app.device();
    let answer: "never" | "error" | "yes" = "never";
    await context.route(LOADS, (route) => {
      if (answer === "error") {
        return route.abort();
      }
      return answer === "yes" ? route.continue() : undefined;
    });
    const page = await context.newPage();
    await page.goto("/2026-07-01");
    const waiting = page.locator(".page-waiting");
    await expect.poll(() => waiting.textContent()).toBe("Loading…");
    answer = "error";
    await page.reload();
    await expect.poll(() => waiting.textContent()).toBe("Couldn’t load. Trying again…");
    expect(await editor(page).count()).toBe(0);
    answer = "yes";
    await editor(page).waitFor();
    expect(await waiting.count()).toBe(0);
  });
});

describe("the entry", () => {
  it("is asked for once, and again when the page comes back", async ({ expect }) => {
    const context = await app.device();
    const loads = countLoads(context);
    const page = await visit(context, "/2026-07-02");
    expect(loads).toHaveLength(1);
    await app.write("2026-07-02", "written since");
    await page.waitForTimeout(1100);
    await comeBack(page);
    await expect.poll(() => text(page)).toBe("written since");
    expect(loads).toHaveLength(2);
  });

  it("is not asked for again when the focus moves within the page", async ({ expect }) => {
    const context = await app.device();
    const loads = countLoads(context);
    const page = await visit(context, "/2026-07-03");
    await page.waitForTimeout(1100);
    await dateButton(page).click();
    await page.locator(".calendar-day").first().waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+k");
    await searchField(page).waitFor();
    await page.keyboard.press("Escape");
    await editor(page).click();
    expect(loads).toHaveLength(1);
  });
});

describe("the device", () => {
  it("keeps nothing but the drafts of unsaved text", async ({ expect }) => {
    await app.write("2026-07-04", "diary text");
    const page = await visit(await app.device(), "/2026-07-04");
    await dateButton(page).click();
    await page.locator(".calendar-day.has-entry").first().waitFor();
    await page.keyboard.press("Escape");
    const stored = () =>
      page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        caches: await caches.keys(),
        workers: (await navigator.serviceWorker.getRegistrations()).length,
      }));
    expect(await stored()).toEqual({ local: [], session: [], caches: [], workers: 0 });
    await cutOff(page);
    await editor(page).focus();
    await page.keyboard.type("x");
    expect((await stored()).local).toEqual(["uta:draft:2026-07-04"]);
  });
});

const gone = (context: BrowserContext, answer = { status: 404 } as object) =>
  context.route(ALL, (route) => route.fulfill(answer));
// `fetch` asks for it, to compare the scripts. The page itself is loaded from its own address.
const deploy = (context: BrowserContext) =>
  context.route(`${app.url}/`, (route) => route.fulfill({ body: "<html>another build</html>" }));

describe("a page that a deploy, or the end of a login, has outdated", () => {
  it("loads itself again, once", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-07-10");
    const visits = countVisits(page);
    await gone(context);
    await deploy(context);
    await page.keyboard.type("typed");
    await expect.poll(() => visits).toHaveLength(1);
    await page.waitForTimeout(6000);
    expect(visits).toHaveLength(1);
    await context.unroute(ALL);
    await expect.poll(() => text(page)).toBe("typed");
    await expect.poll(() => app.body("2026-07-10")).toBe("typed");
  });

  it("does so after the end of a login too", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-07-11");
    const visits = countVisits(page);
    const login = { status: 302, headers: { location: "https://login.test/" } };
    await gone(context, login);
    await context.route(`${app.url}/`, (route) => route.fulfill(login));
    await comeBack(page);
    await expect.poll(() => visits).toHaveLength(1);
  });

  it("waits for a pause in the typing", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-07-12");
    const visits = countVisits(page);
    await gone(context);
    await deploy(context);
    for (let second = 0; second < 5; second++) {
      await page.keyboard.type("a");
      await page.waitForTimeout(1000);
    }
    expect(visits).toEqual([]);
    await expect.poll(() => visits).toHaveLength(1);
  });

  it("stays as it is while the build is the same, or cannot be reached", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-07-13");
    const visits = countVisits(page);
    await gone(context);
    await page.keyboard.type("a");
    await page.waitForTimeout(4000);
    await context.route(`${app.url}/`, (route) => route.abort());
    await page.keyboard.type("b");
    await page.waitForTimeout(4000);
    expect(visits).toEqual([]);
  });
});

const phone = { viewport: { width: 320, height: 600 } };
const LONG = "/2025-09-24";

async function fits(page: Page, message: string, expect: ExpectStatic) {
  await expect.poll(() => notice(page).textContent()).toBe(message);
  const box = (part: string) => page.locator(part).first().boundingBox();
  const search = await box(".bar-search");
  expect((await box(".bar-notice span"))?.height).toBeLessThanOrEqual(search?.height ?? 0);
  // Not only at 320px: Safari can enlarge the page, and the message then takes more lines.
  await page.setViewportSize({ width: 280, height: 600 });
  await expect.poll(async () => (await box(".bar"))?.width).toBe(280);
  expect((await box(".bar-search"))?.y).toBe(search?.y);
}

describe("a message in the header of a small phone", () => {
  it("fits for a conflict", async ({ expect }) => {
    const page = await visit(await app.device(phone), LONG);
    await app.write("2025-09-24", "other");
    await page.keyboard.type("own");
    await fits(page, "Not saved: conflict", expect);
  });

  it("fits for text that is not saved", async ({ expect }) => {
    const context = await app.device(phone);
    await context.clock.install();
    const page = await visit(context, "/2025-09-23");
    await context.route(SAVES, (route) => route.abort());
    await page.keyboard.type("own");
    await page.clock.runFor(35_000);
    await fits(page, "Not saved. Retrying…", expect);
  });

  it("fits for conflicts on other dates", async ({ expect }) => {
    const context = await app.device(phone);
    await leaveDraft(context, "2025-09-17", "own");
    await app.write("2025-09-17", "other");
    const page = await visit(context, "/2025-09-22");
    await fits(page, "Conflict on Sep 17, 2025", expect);
    await leaveDraft(context, "2025-09-10", "own");
    await app.write("2025-09-10", "other");
    await comeBack(page);
    await expect.poll(() => notice(page).textContent()).toBe("2 conflicts");
  });
});
