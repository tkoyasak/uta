import { setTimeout as sleep } from "node:timers/promises";
import type { BrowserContext, Page } from "@playwright/test";
import { formatIsoDate } from "../../src/lib/date";
import {
  ALL,
  LOADS,
  SAVES,
  comeBack,
  converter,
  cutOff,
  dateButton,
  day,
  daysWithEntry,
  editor,
  expect,
  leaveDraft,
  notice,
  requestsTo,
  searchButton,
  searchField,
  test,
  text,
  visit,
  waiting,
} from "./app";

const SCRIPTS = "**/assets/*.js";

const delay = (page: Page, address: string, ms: number) =>
  page.route(address, async (route) => {
    await sleep(ms);
    await route.continue();
  });

// What can be read where the entry belongs, each time that it changes.
async function watchEntry(page: Page) {
  await page.addInitScript(() => {
    const seen: Array<string> = [];
    Object.assign(window, { seen });
    const look = () => {
      const now = document.querySelector("main")?.innerText.trim() ?? "";
      if (now !== seen.at(-1)) {
        seen.push(now);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return () => page.evaluate<Array<string>>("seen");
}

test.describe("the first page", () => {
  test("holds no date of its build, and no preload that WebKit could keep as failed", async ({
    request,
  }) => {
    const shell = await (await request.get("/")).text();
    expect(shell).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(shell).not.toMatch(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
    expect(shell).not.toContain("modulepreload");
  });

  test("gives way to the app without a delay", async ({ page }) => {
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.goto("/2026-07-05");
    await expect(dateButton(page)).toBeVisible();
  });

  test("does not say that it is loading if the app takes only a second to start", async ({
    app,
    page,
  }) => {
    await app.write("2026-07-08", "written before");
    const seen = await watchEntry(page);
    await delay(page, SCRIPTS, 1000);
    await visit(page, "/2026-07-08");
    expect(await seen()).toEqual(["", "written before"]);
  });

  test("goes on saying that it is loading when the app starts", async ({ app, page }) => {
    await app.write("2026-07-09", "written before");
    const seen = await watchEntry(page);
    const { promise: mayStart, resolve: start } = Promise.withResolvers<void>();
    await page.route(SCRIPTS, async (route) => {
      await mayStart;
      await route.continue();
    });
    await delay(page, LOADS, 300);
    await page.goto("/2026-07-09", { waitUntil: "commit" });
    // Not `toBeVisible`: it can look before the style sheet is there to hide the word.
    await expect.poll(seen).toContain("Loading…");
    start();
    await editor(page).waitFor();
    expect(await seen()).toEqual(["", "Loading…", "written before"]);
  });

  test("says that it is loading, and that it failed, until the entry is there", async ({
    page,
  }) => {
    let answer: "never" | "error" | "yes" = "never";
    await page.route(LOADS, (route) => {
      if (answer === "error") {
        return route.abort();
      }
      return answer === "yes" ? route.continue() : undefined;
    });
    await page.goto("/2026-07-01");
    await expect(waiting(page)).toHaveText("Loading…");
    answer = "error";
    await page.reload();
    await expect(waiting(page)).toHaveText("Couldn’t load. Trying again…");
    await expect(editor(page)).toHaveCount(0);
    answer = "yes";
    await expect(editor(page)).toBeVisible();
    await expect(waiting(page)).toHaveCount(0);
  });
});

test.describe("the entry", () => {
  test("is asked for once, and again when the page comes back", async ({ app, page }) => {
    const loads = requestsTo(page, "loadText");
    await visit(page, "/2026-07-02");
    expect(loads).toHaveLength(1);
    await app.write("2026-07-02", "written since");
    await comeBack(page);
    await expect.poll(() => text(page)).toBe("written since");
    expect(loads).toHaveLength(2);
  });

  test("is not asked for again when the focus moves within the page", async ({ page }) => {
    await page.clock.install();
    const loads = requestsTo(page, "loadText");
    await visit(page, "/2026-07-03");
    await page.clock.runFor(60_000);
    await dateButton(page).click();
    await expect(day(page, "2026-07-03")).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+k");
    await expect(searchField(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await editor(page).click();
    await expect(editor(page)).toBeFocused();
    expect(loads).toHaveLength(1);
  });
});

test.describe("the device", () => {
  test("keeps nothing but the drafts of unsaved text", async ({ app, page }) => {
    await app.write("2026-07-04", "diary text");
    await visit(page, "/2026-07-04");
    await dateButton(page).click();
    await expect(daysWithEntry(page)).toHaveCount(1);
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
    expect((await stored()).local).toEqual([expect.stringMatching(/^uta:draft:/)]);
  });
});

test("only the entry has the app's own font, in light and in regular", async ({ app, page }) => {
  await app.write("2026-07-06", "日記 **太字**");
  await visit(page, "/2026-07-06");
  const loaded = () =>
    page.evaluate(() =>
      Array.from(document.fonts)
        .filter(({ family, status }) => family.includes("Gen Interface JP") && status === "loaded")
        .map(({ weight }) => weight),
    );
  await expect.poll(loaded).toEqual(expect.arrayContaining(["300", "400"]));
  await expect(dateButton(page)).not.toHaveCSS("font-family", /Gen Interface JP/);
});

const gapIn = ([japanese = 0, latin = 0, mixed = 0]: Array<number>) =>
  mixed - (japanese + latin) / 2;

test("Japanese and Latin letters are set apart in the entry, but not in code", async ({
  app,
  page,
}) => {
  await app.write("2026-07-07", "日日\naa\n日a\n`日日`\n`aa`\n`日a`");
  await visit(page, "/2026-07-07");
  await page.evaluate(() => document.fonts.ready);
  const widths = await page.locator(".cm-line").evaluateAll((lines) =>
    lines.map((line) => {
      const range = document.createRange();
      range.selectNodeContents(line);
      return range.getBoundingClientRect().width;
    }),
  );
  expect(gapIn(widths.slice(0, 3))).toBeGreaterThan(1);
  expect(gapIn(widths.slice(3))).toBeCloseTo(0, 0);
});

test("the page can call no other server", async ({ page }) => {
  await visit(page);
  const called: Array<string> = [];
  await page.route("https://elsewhere.test/**", (route) => {
    called.push(route.request().url());
    return route.fulfill();
  });
  await page.evaluate(async () => {
    const image = new Image();
    image.src = "https://elsewhere.test/image";
    await Promise.allSettled([
      fetch("https://elsewhere.test/fetch", { mode: "no-cors" }),
      image.decode(),
    ]);
  });
  expect(called).toEqual([]);
});

function visitsOf(page: Page) {
  const visits: Array<string> = [];
  page.on("framenavigated", (frame) => visits.push(frame.url()));
  return visits;
}

const ANOTHER_BUILD = { headers: { "uta-build": "another" } };

const deploy = (context: BrowserContext) =>
  context.route(ALL, (route) => route.fulfill(ANOTHER_BUILD));

// Not one long `runFor`: it ends before the page has the answers to what it fetches meanwhile.
async function pass(page: Page, seconds: number) {
  for (let second = 0; second < seconds; second++) {
    await page.clock.runFor(1000);
  }
}

test.describe("a page that a deploy, or the end of a login, has outdated", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install();
  });

  test("loads itself again, once", async ({ app, context, page }) => {
    await visit(page, "/2026-07-10");
    const visits = visitsOf(page);
    await deploy(context);
    await page.keyboard.type("typed");
    await pass(page, 5);
    await expect.poll(() => visits).toHaveLength(1);
    await expect(editor(page)).toHaveText("typed");
    await pass(page, 30);
    await context.unroute(ALL);
    await pass(page, 10);
    await expect.poll(() => app.body("2026-07-10")).toBe("typed");
    expect(visits).toHaveLength(1);
  });

  test("does so after the end of a login too", async ({ context, page }) => {
    await visit(page, "/2026-07-11");
    const visits = visitsOf(page);
    const login = { status: 302, headers: { location: "https://login.test/" } };
    await context.route(ALL, (route) => route.fulfill(login));
    await comeBack(page);
    await expect.poll(() => visits).toHaveLength(1);
  });

  test("stays on its day, also after midnight", async ({ context, page }) => {
    await page.clock.setSystemTime("2026-07-17T23:59:00+09:00");
    await visit(page);
    await page.keyboard.type("late");
    await page.clock.setSystemTime("2026-07-18T00:01:00+09:00");
    const visits = visitsOf(page);
    await deploy(context);
    await comeBack(page);
    await expect.poll(() => visits).toHaveLength(1);
    await context.unroute(ALL);
    await expect(dateButton(page)).toHaveText(formatIsoDate("2026-07-17"));
    await expect(editor(page)).toHaveText("late");
    await expect(page).toHaveURL("/2026-07-17");
  });

  test("waits for a pause in the typing", async ({ context, page }) => {
    await visit(page, "/2026-07-12");
    const visits = visitsOf(page);
    await deploy(context);
    const refused = page.waitForResponse(SAVES);
    for (let second = 0; second < 10; second++) {
      await page.keyboard.type("a");
      await page.clock.runFor(1000);
      await refused;
    }
    expect(visits).toEqual([]);
    await pass(page, 5);
    await expect.poll(() => visits).toHaveLength(1);
  });

  test("waits for the end of a conversion", async ({ context, page }) => {
    await visit(page, "/2026-07-14");
    const visits = visitsOf(page);
    let answer!: () => void;
    const isAnswered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await context.route(ALL, async (route) => {
      await isAnswered;
      await route.fulfill(ANOTHER_BUILD);
    });
    const isAsking = page.waitForRequest(LOADS);
    await comeBack(page);
    await isAsking;
    const convert = await converter(page);
    await convert.show("にほん");
    await pass(page, 5);
    const refused = page.waitForResponse(LOADS);
    answer();
    await refused;
    await pass(page, 10);
    expect(visits).toEqual([]);
    await convert.accept("日本");
    await pass(page, 5);
    await expect.poll(() => visits).toHaveLength(1);
  });

  test("waits for the end of a conversion in the search field too", async ({ context, page }) => {
    await visit(page, "/2026-07-16");
    const visits = visitsOf(page);
    await searchButton(page).click();
    await expect(searchField(page)).toBeFocused();
    const convert = await converter(page);
    await convert.show("にほん");
    await pass(page, 5);
    await deploy(context);
    const refused = page.waitForResponse(LOADS);
    await comeBack(page);
    await refused;
    await pass(page, 10);
    expect(visits).toEqual([]);
    await convert.accept("日本");
    await pass(page, 5);
    await expect.poll(() => visits).toHaveLength(1);
  });

  test("waits for text that the device cannot store to be saved", async ({
    app,
    context,
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get: () => undefined });
    });
    await visit(page, "/2026-07-15");
    const visits = visitsOf(page);
    await deploy(context);
    const refused = page.waitForResponse(SAVES);
    await page.keyboard.type("typed");
    await page.clock.runFor(1000);
    await refused;
    await pass(page, 10);
    expect(visits).toEqual([]);
    expect(await text(page)).toBe("typed");
    await context.unroute(ALL);
    await pass(page, 10);
    await expect.poll(() => app.body("2026-07-15")).toBe("typed");
    await deploy(context);
    await comeBack(page);
    await expect.poll(() => visits).toHaveLength(1);
  });

  test("is not one whose server fails, or cannot be reached", async ({ context, page }) => {
    await visit(page, "/2026-07-13");
    const visits = visitsOf(page);
    await context.route(ALL, (route) => route.fulfill({ status: 503 }));
    const failed = page.waitForResponse(SAVES);
    await page.keyboard.type("a");
    await pass(page, 5);
    await failed;
    await context.unroute(ALL);
    await context.route(ALL, (route) => route.abort());
    const unreachable = page.waitForEvent("requestfailed");
    await pass(page, 10);
    await unreachable;
    expect(visits).toEqual([]);
  });
});

async function fits(page: Page, message: string) {
  await expect(notice(page)).toHaveText(message);
  const header = page.getByRole("banner");
  const search = await searchButton(page).boundingBox();
  const told = await notice(page).locator("span").first().boundingBox();
  expect(told?.height).toBeLessThanOrEqual(search?.height ?? 0);
  // Not only at 320px: Safari can enlarge the page, and the message then takes more lines.
  await page.setViewportSize({ width: 280, height: 600 });
  await expect.poll(async () => (await header.boundingBox())?.width).toBe(280);
  expect((await searchButton(page).boundingBox())?.y).toBe(search?.y);
}

test.describe("a message in the header of a small phone", () => {
  test.use({ viewport: { width: 320, height: 600 } });

  test("fits for a conflict", async ({ app, page }) => {
    await visit(page, "/2025-09-24");
    await app.write("2025-09-24", "other");
    await page.keyboard.type("own");
    await fits(page, "Not saved: conflict");
  });

  test("fits for text that is not saved", async ({ page }) => {
    await page.clock.install();
    await visit(page, "/2025-09-23");
    await page.route(SAVES, (route) => route.abort());
    await page.keyboard.type("own");
    await page.clock.runFor(35_000);
    await fits(page, "Not saved. Retrying…");
  });

  test("fits for conflicts on other dates", async ({ app, context, page }) => {
    await leaveDraft(context, "2025-09-17", "own");
    await app.write("2025-09-17", "other");
    await visit(page, "/2025-09-22");
    await fits(page, "Conflict on Sep 17, 2025");
    await leaveDraft(context, "2025-09-10", "own");
    await app.write("2025-09-10", "other");
    await comeBack(page);
    await expect(notice(page)).toHaveText("2 conflicts");
  });
});
