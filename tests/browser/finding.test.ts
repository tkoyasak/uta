import { addDays } from "@ui-sdk/core/date";
import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { formatDay } from "../../src/lib/date";
import { focused, startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

const path = (page: Page) => new URL(page.url()).pathname;
const inEditor = (page: Page) => expect.poll(() => focused(page)).toContain("cm-content");

async function openPalette(page: Page) {
  await page.keyboard.press("ControlOrMeta+k");
  await expect.poll(() => focused(page)).toContain("palette-input");
}

/** A page at today, with everything loaded. */
async function ready() {
  const page = await visit(await app.device(), app);
  await page.locator(".calendar-trigger").waitFor();
  const { date } = await app.read("today");
  return { page, today: date };
}

describe("by keyboard alone", () => {
  it("goes through the calendar to another date and types there", async () => {
    const { page, today } = await ready();
    const yesterday = addDays(today, -1);
    await app.write(yesterday, "");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect.poll(() => focused(page)).toContain("calendar-trigger");
    await page.keyboard.press("Enter");
    await expect.poll(() => focused(page)).toContain("calendar-day");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await page.waitForURL(`${app.url}/${yesterday}`);
    await inEditor(page);
    await page.keyboard.type("yesterday");
    await expect.poll(() => app.body(yesterday)).toBe("yesterday");
  });

  it("goes through the palette to a typed date and back to today", async () => {
    await app.write("2026-01-20", "");
    const { page } = await ready();
    await openPalette(page);
    await page.keyboard.type("2026-01-20");
    await page.keyboard.press("Enter");
    await page.waitForURL(`${app.url}/2026-01-20`);
    await inEditor(page);
    await page.keyboard.type("that day");
    await expect.poll(() => app.body("2026-01-20")).toBe("that day");

    await openPalette(page);
    await page.keyboard.type("go to today");
    await page.keyboard.press("Enter");
    await expect.poll(() => path(page)).toBe("/");
    await inEditor(page);
  });

  it("finds a text and goes to its date", async () => {
    await app.write("2026-01-21", "the zebra ran");
    const { page } = await ready();
    await openPalette(page);
    await page.keyboard.type("Zebra");
    await page.locator(".palette-match").waitFor();
    await page.keyboard.press("Enter");
    await page.waitForURL(`${app.url}/2026-01-21`);
    await inEditor(page);
    await expect.poll(() => text(page)).toBe("the zebra ran");
  });

  it("formats from the palette, with the cursor back in the editor", async () => {
    await app.write("2026-01-22", "*  one");
    const page = await visit(await app.device(), app, "/2026-01-22");
    await page.locator(".calendar-trigger").waitFor();
    await openPalette(page);
    await page.keyboard.type("format");
    await page.keyboard.press("Enter");
    await expect.poll(() => text(page)).toBe("* one\n");
    await inEditor(page);
  });

  it("returns to the editor when the date picked is the one in sight", async () => {
    const { page, today } = await ready();
    await openPalette(page);
    await page.keyboard.type(today);
    await page.keyboard.press("Enter");
    await inEditor(page);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await expect.poll(() => focused(page)).toContain("calendar-day");
    await page.keyboard.press("Enter");
    await inEditor(page);
    expect(path(page)).toBe("/");
  });
});

describe("a click on the open day in the calendar", () => {
  it("closes the calendar and returns to the editor", async () => {
    const { page } = await ready();
    await page.locator(".calendar-trigger").click();
    await page.locator(".calendar-day[data-selected]").click();
    await page.locator(".calendar-popup").waitFor({ state: "detached" });
    expect(await focused(page)).toContain("cm-content");
    expect(path(page)).toBe("/");
  });
});

/** A page at today, and a date whose entry does not arrive until `arrive`. */
async function slowDate(date: string) {
  await app.write(date, "slow");
  const context = await app.device();
  const answer = Promise.withResolvers<void>();
  let slow = false;
  await context.route(`**/api/entries/${date}`, async (route) => {
    if (slow) {
      await answer.promise;
    }
    await route.continue();
  });
  const page = await visit(context, app);
  await page.locator(".calendar-trigger").waitFor();
  const hold = () => {
    slow = true;
  };
  return { page, hold, arrive: answer.resolve };
}

/** Picks `date` with the pointer, which leaves the focus in the editor until the palette opens. */
async function searchFor(page: Page, date: string) {
  await page.locator(".bar-search").click();
  await page.locator(".palette-input").fill(date);
  await page.keyboard.press("Enter");
}

describe("while another date loads slowly", () => {
  it("keeps the focus in the header, not on the page as a whole", async () => {
    const { page, hold, arrive } = await slowDate("2026-01-29");
    hold();
    await searchFor(page, "2026-01-29");
    await expect.poll(() => page.locator(".cm-content, [role=dialog]").count()).toBe(0);
    // Chrome gives it back to the search button that was clicked, which WebKit never focused.
    await expect.poll(() => focused(page)).toMatch(/calendar-trigger|bar-search/);
    arrive();
    await inEditor(page);
  });

  it("does the same after Back", async () => {
    const { page, hold, arrive } = await slowDate("2026-01-30");
    await searchFor(page, "2026-01-30");
    await expect.poll(() => text(page)).toBe("slow");
    await page.goBack();
    await inEditor(page);
    hold();
    await page.goForward();
    await expect.poll(() => focused(page)).toContain("calendar-trigger");
    arrive();
    await inEditor(page);
  });
});

describe("the address", () => {
  it("follows back and forward", async () => {
    await app.write("2026-01-23", "one");
    await app.write("2026-01-24", "two");
    const page = await visit(await app.device(), app, "/2026-01-23");
    await page.locator(".calendar-trigger").waitFor();
    await openPalette(page);
    await page.keyboard.type("2026-01-24");
    await page.keyboard.press("Enter");
    await expect.poll(() => text(page)).toBe("two");
    await page.goBack();
    await expect.poll(() => text(page)).toBe("one");
    await page.goForward();
    await expect.poll(() => text(page)).toBe("two");
  });

  for (const [name, at] of [
    ["a later date", "/2126-01-01"],
    ["no date", "/2026-02-30"],
  ] as const) {
    it(`leads to today when it names ${name}`, async () => {
      const page = await visit(await app.device(), app, at);
      const { date } = await app.read("today");
      await expect.poll(() => path(page)).toBe("/");
      await expect.poll(() => page.title()).toContain(date.slice(0, 4));
      await page.goto("about:blank");
    });
  }
});

/**
 * A page past midnight. The last that the server told it is that `yesterday` is today. It was opened
 * at /, or `daysBack` days before `yesterday`. An answer about today waits for `answer`.
 */
async function leftOpen(daysBack: number) {
  const { date: today } = await app.read("today");
  const yesterday = addDays(today, -1);
  await app.write(yesterday, "before midnight");
  const context = await app.device();
  await context.clock.install({ time: new Date(`${yesterday}T23:55:00+09:00`) });
  const gate = Promise.withResolvers<void>();
  let midnight = false;
  await context.route("**/api/entries/*", async (route) => {
    const asked = route.request().url().split("/").at(-1)!;
    if (!midnight) {
      const body = await app.read(asked === "today" ? yesterday : asked);
      return route.fulfill({ json: { ...body, today: yesterday } });
    }
    if (asked === "today") {
      await gate.promise;
    }
    return route.fallback();
  });
  const at = daysBack === 0 ? "/" : `/${addDays(yesterday, -daysBack)}`;
  const page = await visit(context, app, at);
  await page.locator(".calendar-trigger").waitFor();
  midnight = true;
  await page.clock.setSystemTime(new Date(`${today}T00:05:00+09:00`));
  return { page, today, yesterday, answer: () => gate.resolve() };
}

async function choose(page: Page, wanted: string) {
  await openPalette(page);
  await page.keyboard.type(wanted);
  await page.keyboard.press("Enter");
}

describe("today's date", () => {
  it("leads to / and stays there when picked again", async () => {
    const { page, today } = await ready();
    await choose(page, addDays(today, -1));
    await expect.poll(() => path(page)).toBe(`/${addDays(today, -1)}`);
    await inEditor(page);
    await choose(page, today);
    await expect.poll(() => path(page)).toBe("/");
    await inEditor(page);
    const asked: Array<string> = [];
    page.on("request", (request) => asked.push(request.url()));
    await choose(page, today);
    await inEditor(page);
    await choose(page, "go to today");
    await inEditor(page);
    expect(path(page)).toBe("/");
    expect(asked.filter((url) => url.includes("/api/entries/"))).toEqual([]);
  });

  it("is in the header before the server answers", async () => {
    const { page, today } = await ready();
    await choose(page, addDays(today, -1));
    await expect.poll(() => path(page)).toBe(`/${addDays(today, -1)}`);
    await inEditor(page);
    const gate = Promise.withResolvers<void>();
    await page.route("**/api/entries/today", async (route) => {
      await gate.promise;
      await route.continue();
    });
    await choose(page, "go to today");
    await expect.poll(() => page.locator(".bar-date").textContent()).toBe(formatDay(today));
    expect(await page.locator(".cm-content").count()).toBe(0);
    gate.resolve();
    await inEditor(page);
  });
});

describe("a page left open over midnight", () => {
  it("stays on its day when that date is picked", async () => {
    const { page, yesterday } = await leftOpen(0);
    await choose(page, yesterday);
    await expect.poll(() => path(page)).toBe(`/${yesterday}`);
    await inEditor(page);
    expect(await page.title()).toContain(formatDay(yesterday));
    expect(await text(page)).toBe("before midnight");
  });

  it("goes to the day before when that day is picked in the calendar", async () => {
    const { page, yesterday } = await leftOpen(1);
    await page.locator(".calendar-trigger").click();
    if (yesterday.endsWith("-01")) {
      await page.getByRole("button", { name: "Next month" }).click();
    }
    await page.locator(`.calendar-day[data-value="${yesterday}"]`).click();
    await expect.poll(() => text(page)).toBe("before midnight");
    expect(await page.title()).toContain(formatDay(yesterday));
    expect(path(page)).toBe(`/${yesterday}`);
  });

  for (const [name, daysBack, ask] of [
    ["the command", 0, (page: Page) => choose(page, "go to today")],
    [
      "the button in the calendar",
      1,
      async (page: Page) => {
        await page.locator(".calendar-trigger").click();
        await page.locator(".calendar-today").click();
      },
    ],
  ] as const) {
    it(`goes to the new day with ${name}, and names no day before it is known`, async () => {
      const { page, today, answer } = await leftOpen(daysBack);
      await ask(page);
      await expect.poll(() => page.title()).toBe("Uta");
      expect(await page.locator(".bar-date").textContent()).toBe("");
      expect(path(page)).toBe("/");
      answer();
      await expect.poll(() => page.locator(".bar-date").textContent()).toBe(formatDay(today));
      expect(await page.title()).toContain(formatDay(today));
      await inEditor(page);
      await page.locator(".calendar-trigger").click();
      await expect.poll(() => focused(page)).toContain("calendar-day");
    });
  }
});

describe("the calendar without a connection", () => {
  it("says that the marks could not be loaded, and gets them while it stays open", async () => {
    await app.write("2026-01-26", "marked");
    const context = await app.device();
    let down = true;
    await context.route("**/api/dates?*", (route) => (down ? route.abort() : route.continue()));
    const page = await visit(context, app, "/2026-01-26");
    await page.locator(".calendar-trigger").click();
    const status = page.locator(".calendar-status");
    await expect.poll(() => status.textContent()).toBe("Couldn’t load the marks. Trying again…");
    expect(await page.locator(".has-entry").count()).toBe(0);
    down = false;
    await expect.poll(() => page.locator(".has-entry").count()).toBeGreaterThan(0);
    expect(await status.textContent()).toBe("");
  });
});

/** A page that has everything but `part`, which does not arrive until `arrive`. */
async function onTheWay(
  part: "CalendarPopup" | "CommandPalette",
  context: BrowserContext,
  at: string,
) {
  const gate = Promise.withResolvers<void>();
  await context.route(`**/assets/${part}-*.js`, async (route) => {
    await gate.promise;
    await route.continue();
  });
  const page = await visit(context, app, at);
  return { page, arrive: gate.resolve };
}

const calendarOnTheWay = (context: BrowserContext, at: string) =>
  onTheWay("CalendarPopup", context, at);

describe("before the calendar has loaded", () => {
  it("opens it once it is there, if the date was tapped", async () => {
    const context = await app.device();
    const { page, arrive } = await calendarOnTheWay(context, "/2026-01-27");
    await page.locator(".bar-label").click();
    arrive();
    await expect.poll(() => focused(page)).toContain("calendar-day");
  });

  it("does not open it over a writer who went on typing after the tap", async () => {
    const context = await app.device();
    const { page, arrive } = await calendarOnTheWay(context, "/2026-01-28");
    await page.locator(".bar-label").click();
    await page.locator(".cm-content").click();
    await page.keyboard.type("on");
    arrive();
    await page.locator(".calendar-trigger").waitFor();
    await page.keyboard.type(" and on");
    expect(await page.getByRole("dialog").count()).toBe(0);
    expect(await text(page)).toBe("on and on");
  });

  it("shows the date where its button will be", async () => {
    const context = await app.device({ viewport: { width: 390, height: 844 } });
    const { page, arrive } = await calendarOnTheWay(context, "/2026-01-25");
    const label = page.locator(".bar-label");
    const [shown, place] = [await label.textContent(), await label.boundingBox()];
    arrive();
    const button = page.locator(".calendar-trigger");
    await button.waitFor();
    expect(await button.textContent()).toBe(shown);
    expect(await button.boundingBox()).toEqual(place);
  });
});

describe("before the palette has loaded", () => {
  it("opens it once it is there, if it was asked for", async () => {
    const { page, arrive } = await onTheWay("CommandPalette", await app.device(), "/2026-01-31");
    const button = page.locator(".bar-search");
    await button.click();
    await expect.poll(() => button.getAttribute("aria-busy")).toBe("true");
    arrive();
    await expect.poll(() => focused(page)).toContain("palette-input");
    expect(await button.getAttribute("aria-busy")).toBe("false");
  });

  it("does not open it over a writer who went on typing", async () => {
    const { page, arrive } = await onTheWay("CommandPalette", await app.device(), "/2026-02-01");
    await page.locator(".calendar-trigger").waitFor();
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("on");
    const loaded = page.waitForResponse("**/assets/CommandPalette-*.js");
    arrive();
    await (await loaded).finished();
    await page.waitForTimeout(500);
    await page.keyboard.type(" and on");
    expect(await page.getByRole("dialog").count()).toBe(0);
    expect(await text(page)).toBe("on and on");
    await openPalette(page);
  });
});
