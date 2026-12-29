import type { BrowserContext, Page } from "playwright-core";
import { describe, it } from "vite-plus/test";
import { dateInTokyo, formatDate } from "../../src/diary/date";
import {
  ALL,
  LOADS,
  converter,
  dateButton,
  editor,
  focused,
  leaveDraft,
  notice,
  searchField,
  text,
  useApp,
  visit,
} from "./app";

const app = useApp();

async function search(page: Page, typed: string) {
  await page.keyboard.press("ControlOrMeta+k");
  await searchField(page).waitFor();
  await page.keyboard.type(typed);
}

describe("the calendar", () => {
  it("leads to another date by keyboard, where the writer can type at once", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-05-10");
    await dateButton(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => focused(page)).toContain("calendar-day");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/2026-05-02");
    await expect.poll(() => focused(page)).toContain("cm-content");
    await page.keyboard.type("found");
    await expect.poll(() => app.body("2026-05-02")).toBe("found");
    expect(await page.title()).toBe("Sat, May 2, 2026 · Uta");
  });

  it("marks the days with an entry", async ({ expect }) => {
    await app.write("2025-02-03", "text");
    const page = await visit(await app.device(), "/2025-02-10");
    await dateButton(page).click();
    const marked = page.locator(".calendar-day.has-entry");
    await expect.poll(() => marked.count()).toBe(1);
    expect(await marked.textContent()).toBe("3");
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect.poll(() => marked.count()).toBe(0);
  });

  it("goes back to the editor when the open day is picked", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-05-11");
    await dateButton(page).click();
    await page
      .locator(".calendar-day[aria-selected=true], [aria-selected=true] .calendar-day")
      .click();
    await expect.poll(() => focused(page)).toContain("cm-content");
    expect(await page.locator(".calendar").count()).toBe(0);
  });

  it("says that it has no marks without a connection, and gets them while it is open", async ({
    expect,
  }) => {
    await app.write("2025-03-03", "text");
    const context = await app.device();
    const page = await visit(context, "/2025-03-10");
    let isDown = true;
    await context.route("**/_serverFn/data/fetchDates*", (route) =>
      isDown ? route.abort() : route.continue(),
    );
    await dateButton(page).click();
    const status = page.locator(".calendar-status");
    await expect.poll(() => status.textContent()).toContain("Trying again");
    isDown = false;
    await expect.poll(() => page.locator(".calendar-day.has-entry").count()).toBe(1);
    expect(await status.textContent()).toBe("");
  });
});

describe("the search", () => {
  it("leads to a match", async ({ expect }) => {
    await app.write("2026-05-20", "ペンギンを見た");
    const page = await visit(await app.device(), "/2026-05-21");
    await search(page, "ペンギン");
    await page.locator(".search-match").waitFor();
    expect(await page.locator(".search-match mark").textContent()).toBe("ペンギン");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/2026-05-20");
    await expect.poll(() => focused(page)).toContain("cm-content");
  });

  it("leads to a typed date, and back to today", async () => {
    const page = await visit(await app.device(), "/2026-05-22");
    await search(page, "2026/5/3");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/2026-05-03");
    await editor(page).waitFor();
    await search(page, "today");
    await page.keyboard.press("Enter");
    await page.waitForURL(app.url);
  });

  it("does not search for the text of a conversion that goes on", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-05-23");
    const asked: Array<string> = [];
    page.on("request", (request) => {
      if (request.url().includes("findEntries")) {
        asked.push(request.postData() ?? "");
      }
    });
    await search(page, "");
    const convert = await converter(page);
    await convert.show("あめ");
    await page.waitForTimeout(600);
    expect(asked).toEqual([]);
    await convert.accept("雨");
    await expect.poll(() => asked).toHaveLength(1);
    expect(asked[0]).toContain("雨");
  });

  it("goes on with older matches at the end of the list", async ({ expect }) => {
    const dates = Array.from({ length: 55 }, (_, index) =>
      new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10),
    );
    await Promise.all(dates.map((date) => app.write(date, "かもめ")));
    const page = await visit(await app.device(), "/2026-05-24");
    await search(page, "かもめ");
    await expect.poll(() => page.locator(".search-match").count()).toBe(50);
    await page.locator(".search-match").last().scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator(".search-match").count()).toBe(55);
  });

  it("says that it found nothing, or failed, and tries again", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-05-25");
    let isDown = true;
    await context.route("**/_serverFn/data/findEntries", (route) =>
      isDown ? route.abort() : route.continue(),
    );
    await search(page, "nothing like this");
    const status = page.locator(".search-status");
    await expect.poll(() => status.textContent()).toBe("Search failed. Trying again…");
    isDown = false;
    await expect.poll(() => status.textContent()).toBe("No entries contain this text.");
  });

  it("formats the entry, with the cursor back in the editor", async ({ expect }) => {
    await app.write("2026-05-26", "*  one");
    const page = await visit(await app.device(), "/2026-05-26");
    await search(page, "format");
    await page.keyboard.press("Enter");
    await expect.poll(() => text(page)).toBe("* one\n");
    expect(await focused(page)).toContain("cm-content");
  });
});

describe("the address", () => {
  it("follows Back and Forward", async ({ expect }) => {
    await app.write("2026-06-01", "first");
    await app.write("2026-06-02", "second");
    const page = await visit(await app.device(), "/2026-06-01");
    await search(page, "2026-06-02");
    await page.keyboard.press("Enter");
    await expect.poll(() => text(page)).toBe("second");
    await page.goBack();
    await expect.poll(() => text(page)).toBe("first");
    await page.goForward();
    await expect.poll(() => text(page)).toBe("second");
  });

  it.for([`/${dateInTokyo(new Date())}`, "/2999-01-01", "/2026-02-30", "/nonsense", "/a/b"])(
    "%s leads to today",
    async (at, { expect }) => {
      const page = await visit(await app.device(), at);
      await expect.poll(() => page.url()).toBe(`${app.url}/`);
    },
  );

  it("names the date in the header before the server answers", async ({ expect }) => {
    const context = await app.device();
    await context.route(LOADS, () => {});
    const page = await context.newPage();
    await page.goto("/2026-06-03");
    await expect.poll(() => dateButton(page).textContent()).toBe(formatDate("2026-06-03"));
  });
});

describe("while another date loads slowly", () => {
  it("the focus stays in the header, also after Back", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-06-04");
    const answers: Array<() => void> = [];
    await context.route(LOADS, async (route) => {
      await new Promise<void>((resolve) => {
        answers.push(resolve);
      });
      await route.continue();
    });
    await search(page, "2026-06-05");
    await page.keyboard.press("Enter");
    await page.locator(".page-waiting").waitFor();
    expect(await focused(page)).toContain("calendar-trigger");
    await expect.poll(() => answers).toHaveLength(1);
    answers.pop()?.();
    await expect.poll(() => focused(page)).toContain("cm-content");
    await page.goBack();
    await page.locator(".page-waiting").waitFor();
    expect(await focused(page)).toContain("calendar-trigger");
  });
});

async function overMidnight(
  today: string,
  tomorrow: string,
  { context, at }: { context?: BrowserContext; at?: string } = {},
) {
  context ??= await app.device();
  let isTomorrow = false;
  await context.clock.setFixedTime(new Date(`${today}T14:59:00Z`));
  await context.route(ALL, async (route) => {
    const url = new URL(route.request().url());
    const args = url.searchParams.get("args");
    const now = isTomorrow ? tomorrow : today;
    if (args !== null) {
      url.searchParams.set("args", args.replace('"today"', `"${now}"`));
    }
    const response = await route.fetch({
      url: url.href,
      headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" },
    });
    const body = (await response.text()).replaceAll(/"today":"[^"]+"/g, `"today":"${now}"`);
    await route.fulfill({ response, body });
  });
  const page = await visit(context, at);
  isTomorrow = true;
  await context.clock.setFixedTime(new Date(`${today}T15:01:00Z`));
  return page;
}

describe("a page that is left open over midnight", () => {
  it("stays on its day until the writer goes to today", async ({ expect }) => {
    const page = await overMidnight("2026-06-10", "2026-06-11");
    await page.keyboard.type("late");
    await expect.poll(() => app.body("2026-06-10")).toBe("late");
    expect(await dateButton(page).textContent()).toBe(formatDate("2026-06-10"));
    await dateButton(page).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect.poll(() => dateButton(page).textContent()).toBe(formatDate("2026-06-11"));
    expect(await text(page)).toBe("");
    expect(new URL(page.url()).pathname).toBe("/");
  });

  it("leads to a conflict on the day that has ended", async ({ expect }) => {
    const context = await app.device();
    await leaveDraft(context, "2026-06-12", "own");
    await app.write("2026-06-12", "other");
    const page = await overMidnight("2026-06-12", "2026-06-13", { context, at: "/2026-06-01" });
    await notice(page).getByRole("link").click();
    await page.locator(".conflict-note").waitFor();
    expect(await dateButton(page).textContent()).toBe(formatDate("2026-06-12"));
  });

  it("leads to the day before by the calendar", async ({ expect }) => {
    const page = await overMidnight("2026-06-20", "2026-06-21");
    await dateButton(page).click();
    await page.locator('.calendar-day:text-is("19")').click();
    await expect.poll(() => dateButton(page).textContent()).toBe(formatDate("2026-06-19"));
    expect(await notice(page).textContent()).toBe("");
  });
});
