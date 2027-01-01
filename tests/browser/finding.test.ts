import type { Page } from "@playwright/test";
import { formatIsoDate, todayInTokyo } from "../../src/lib/date";
import {
  DATES,
  LOADS,
  SEARCHES,
  conflictNote,
  converter,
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

async function search(page: Page, typed: string) {
  await page.keyboard.press("ControlOrMeta+k");
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.type(typed);
}

const calendar = (page: Page) => page.getByRole("dialog", { name: "Choose a date" });
const monthSelect = (page: Page) => calendar(page).getByRole("combobox", { name: "Month" });
const months = (page: Page) => page.getByRole("listbox", { name: "Month" }).getByRole("option");
const searchDialog = (page: Page) => page.getByRole("dialog", { name: "Search" });
const matches = (page: Page) => searchDialog(page).getByRole("option");

const PHONE = { width: 393, height: 750 };

const boxesOfDays = (page: Page) =>
  calendar(page)
    .getByRole("gridcell")
    .evaluateAll((cells) =>
      cells.map((cell) => {
        const { x, y, width, height, right } = cell.getBoundingClientRect();
        return { x, y, width, height, right };
      }),
    );

const boxOfFocus = (page: Page) =>
  page.evaluate(() => {
    const { x, y, width, height, right } = document.activeElement!.getBoundingClientRect();
    return { x, y, width, height, right };
  });

async function daysInARow(page: Page) {
  const boxes = await boxesOfDays(page);
  return boxes.filter(({ y }) => y === boxes[0]!.y).length;
}

test.describe("the calendar", () => {
  test("leads to another date by keyboard, where the user can type at once", async ({
    app,
    page,
  }) => {
    await visit(page, "/2026-05-10");
    await dateButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(day(page, "2026-05-10")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(day(page, "2026-05-08")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/2026-05-08");
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("found");
    await expect.poll(() => app.body("2026-05-08")).toBe("found");
    await expect(page).toHaveTitle("2026-05-08 – Uta");
  });

  test("starts at the open date, whatever date the page had first", async ({ page }) => {
    await visit(page, "/2026-05-10");
    await search(page, "2025-08-20");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/2025-08-20");
    await expect(editor(page)).toBeFocused();
    await dateButton(page).click();
    await expect(monthSelect(page)).toHaveText("August 2025");
    await expect(day(page, "2025-08-20")).toBeFocused();
  });

  test("starts at the open date again after the focus was on another day", async ({ page }) => {
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await expect(day(page, "2026-05-10")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(day(page, "2026-05-09")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(calendar(page)).toBeHidden();
    await dateButton(page).click();
    await expect(day(page, "2026-05-10")).toBeFocused();
  });

  test("has a button that is as wide on every date", async ({ page }) => {
    const widths = new Set<number | undefined>();
    for (const date of ["06", "07", "08", "09", "10", "11", "12"]) {
      await visit(page, `/2026-05-${date}`);
      widths.add((await dateButton(page).boundingBox())?.width);
    }
    expect(widths.size).toBe(1);
  });

  test("opens where the search does, and as wide", async ({ page }) => {
    await visit(page, "/2026-05-10");
    for (const size of [PHONE, { width: 1200, height: 800 }]) {
      await page.setViewportSize(size);
      await page.keyboard.press("ControlOrMeta+k");
      const search = (await searchDialog(page).boundingBox())!;
      await page.keyboard.press("Escape");
      await expect(searchDialog(page)).toBeHidden();
      await dateButton(page).click();
      const { x, y, width } = (await calendar(page).boundingBox())!;
      expect({ x, y, width }).toEqual({ x: search.x, y: search.y, width: search.width });
      await page.keyboard.press("Escape");
      await expect(calendar(page)).toBeHidden();
    }
  });

  test("lets the days follow each other without gaps, in as many rows as they need", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await expect(calendar(page).getByRole("gridcell")).toHaveCount(31);
    const boxes = await boxesOfDays(page);
    const first = boxes[0]!;
    const inARow = await daysInARow(page);
    expect(inARow).toBeGreaterThan(1);
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeCloseTo(first.x + (index % inARow) * first.width, 0);
      expect(box.y).toBeCloseTo(first.y + Math.floor(index / inARow) * first.height, 0);
    }
  });

  test("goes by Down and Up to the day right below and above", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await visit(page, "/2026-04-10");
    await dateButton(page).click();
    await expect(day(page, "2026-04-10")).toBeFocused();
    const from = await boxOfFocus(page);
    await page.keyboard.press("ArrowDown");
    const below = await boxOfFocus(page);
    expect(below.x).toBeCloseTo(from.x, 0);
    expect(below.y).toBeCloseTo(from.y + from.height, 0);
    await page.keyboard.press("ArrowUp");
    await expect(day(page, "2026-04-10")).toBeFocused();
  });

  test("goes by Down and Up on into the next and the previous month", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await visit(page, "/2026-04-28");
    await dateButton(page).click();
    await expect(day(page, "2026-04-28")).toBeFocused();
    const days = await daysInARow(page);
    const below = Temporal.PlainDate.from("2026-04-28").add({ days }).toString();
    await page.keyboard.press("ArrowDown");
    await expect(monthSelect(page)).toHaveText("May 2026");
    await expect(day(page, below)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(day(page, "2026-04-28")).toBeFocused();
  });

  test("goes by Home and End to the first and last day of the row", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await visit(page, "/2026-05-12");
    await dateButton(page).click();
    await expect(day(page, "2026-05-12")).toBeFocused();
    const from = await boxOfFocus(page);
    const boxes = await boxesOfDays(page);
    await page.keyboard.press("Home");
    const first = await boxOfFocus(page);
    expect([first.x, first.y]).toEqual([boxes[0]!.x, from.y]);
    await page.keyboard.press("End");
    const last = await boxOfFocus(page);
    expect([last.right, last.y]).toEqual([Math.max(...boxes.map(({ right }) => right)), from.y]);
  });

  test("stops the keys at today and at its first day", async ({ page }) => {
    await page.clock.setFixedTime("2026-05-12T12:00:00+09:00");
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await expect(day(page, "2026-05-10")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(day(page, "2026-05-12")).toBeFocused();
    await page.keyboard.press("Escape");
    await visit(page, "/2020-01-03");
    await dateButton(page).click();
    await expect(day(page, "2020-01-03")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(day(page, "2020-01-01")).toBeFocused();
  });

  test("gives way to the search by its keys, which work as before afterwards", async ({ page }) => {
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await expect(day(page, "2026-05-10")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(searchField(page)).toBeFocused();
    await expect(calendar(page)).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dateButton(page)).toBeFocused();
    await editor(page).focus();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(searchField(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor(page)).toBeFocused();
  });

  test("marks the days with an entry", async ({ app, page }) => {
    await app.write("2025-02-03", "text");
    await visit(page, "/2025-02-10");
    await dateButton(page).click();
    await expect(daysWithEntry(page)).toHaveText(["3"]);
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(day(page, "2025-01-03")).toBeVisible();
    await expect(daysWithEntry(page)).toHaveCount(0);
  });

  test("has the marks of the open month from the start", async ({ app, page }) => {
    await app.write("2025-02-03", "text");
    const answered = page.waitForResponse(DATES);
    await visit(page, "/2025-02-10");
    await (await answered).finished();
    await page.route(DATES, () => {});
    await dateButton(page).click();
    await expect(daysWithEntry(page)).toHaveText(["3"]);
  });

  test("closes for good when a day of another month is picked", async ({ page }) => {
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await page.getByRole("button", { name: "Previous month" }).click();
    await day(page, "2026-04-15").click();
    await expect(page).toHaveURL("/2026-04-15");
    await expect(editor(page)).toBeFocused();
    await expect(calendar(page)).toBeHidden();
  });

  test("leads to a month of another year in one choice", async ({ app, page }) => {
    await app.write("2024-02-03", "text");
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await expect(monthSelect(page)).toHaveText("May 2026");
    await monthSelect(page).click();
    await months(page).filter({ hasText: "February 2024" }).click();
    await expect(daysWithEntry(page)).toHaveText(["3"]);
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(monthSelect(page)).toHaveText("January 2024");
  });

  test("offers the months up to the one of today", async ({ page }) => {
    await page.clock.setFixedTime("2026-05-31T12:00:00+09:00");
    await visit(page, "/2025-08-10");
    await dateButton(page).click();
    await monthSelect(page).click();
    await expect(months(page).first()).toHaveText("January 2020");
    await expect(months(page).last()).toHaveText("May 2026");
  });

  test("starts at its first month for a date from before it", async ({ page }) => {
    await visit(page, "/2019-05-10");
    await dateButton(page).click();
    await expect(monthSelect(page)).toHaveText("January 2020");
    await expect(day(page, "2020-01-01")).toBeFocused();
  });

  test.describe("on a touch screen", () => {
    test.use({ hasTouch: true });

    test("opens the list of months at the one it shows", async ({ page }) => {
      await visit(page, "/2026-05-10");
      await dateButton(page).tap();
      await monthSelect(page).tap();
      await expect(months(page).filter({ hasText: "May 2026" })).toBeInViewport({ ratio: 1 });
    });
  });

  test("moves the list of months by the wheel, and not by pointing at its ends", async ({
    page,
  }) => {
    await visit(page, "/2025-05-10");
    await dateButton(page).click();
    await monthSelect(page).click();
    await expect(months(page).filter({ hasText: "May 2025" })).toBeFocused();
    const list = page.getByRole("listbox", { name: "Month" });
    const scrolled = () => list.evaluate((element) => element.scrollTop);
    const { x, y, width, height } = (await list.boundingBox())!;
    const before = await scrolled();
    for (const at of [y + height - 8, y + 8]) {
      await page.mouse.move(x + width / 2, at, { steps: 5 });
      expect(await scrolled()).toBe(before);
    }
    await page.mouse.wheel(0, 200);
    await expect.poll(scrolled).toBeGreaterThan(before);
  });

  test("closes only the list of months with Escape", async ({ page }) => {
    await visit(page, "/2026-05-10");
    await dateButton(page).click();
    await monthSelect(page).click();
    await expect(months(page).filter({ hasText: "May 2026" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(months(page)).toHaveCount(0);
    await expect(calendar(page)).toBeVisible();
  });

  test("leads to another month by keyboard", async ({ page }) => {
    await visit(page, "/2026-05-10");
    await dateButton(page).press("Enter");
    await monthSelect(page).press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(monthSelect(page)).toHaveText("April 2026");
    await expect(monthSelect(page)).toBeFocused();
    await expect(day(page, "2026-04-01")).toBeVisible();
  });

  test("marks today and no other day", async ({ page }) => {
    await visit(page);
    await dateButton(page).click();
    await expect(day(page, todayInTokyo())).toHaveAttribute("aria-current", "date");
    await expect(calendar(page).locator('[aria-current="date"]')).toHaveCount(1);
  });

  test("goes back to the editor when the open day is picked", async ({ page }) => {
    await visit(page, "/2026-05-11");
    await dateButton(page).click();
    const open = page.getByRole("gridcell", { selected: true });
    await expect(open).toHaveText("11");
    await open.click();
    await expect(editor(page)).toBeFocused();
    await expect(calendar(page)).toBeHidden();
  });

  test("says that it has no marks without a connection, and gets them while it is open", async ({
    app,
    page,
  }) => {
    await app.write("2025-03-03", "text");
    let isDown = true;
    await page.route(DATES, (route) => (isDown ? route.abort() : route.continue()));
    await visit(page, "/2025-03-10");
    await dateButton(page).click();
    const status = calendar(page).getByRole("status");
    await expect(status).toContainText("Trying again");
    isDown = false;
    await expect(daysWithEntry(page)).toHaveCount(1);
    await expect(status).toBeEmpty();
  });
});

test.describe("the search", () => {
  test("has a button that shows its keys to the keyboard and the pointer", async ({ page }) => {
    await visit(page, "/2026-05-29");
    const hint = page.getByRole("tooltip", { name: "Search" });
    await expect(hint).toBeHidden();
    await dateButton(page).focus();
    await page.keyboard.press("Tab");
    await expect(searchButton(page)).toBeFocused();
    await expect(hint).toHaveText(/⌘K|Ctrl\+K/);
    await expect(hint).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(hint).toBeHidden();
    await searchButton(page).hover();
    await expect(hint).toBeVisible();
    await searchButton(page).click();
    await expect(searchField(page)).toBeFocused();
    await expect(hint).toBeHidden();
  });

  test("leads to a match", async ({ app, page }) => {
    await app.write("2026-05-20", "ペンギンを見た");
    await visit(page, "/2026-05-21");
    await search(page, "ペンギン");
    await expect(matches(page).locator("mark")).toHaveText("ペンギン");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/2026-05-20");
    await expect(editor(page)).toBeFocused();
  });

  test("leads to a typed date, and back to today", async ({ page }) => {
    await visit(page, "/2026-05-22");
    await search(page, "2026/5/3");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/2026-05-03");
    await editor(page).waitFor();
    await search(page, "today");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/");
  });

  test("does not search for the text of a conversion that goes on", async ({ page }) => {
    await page.clock.install();
    await visit(page, "/2026-05-23");
    const searches = requestsTo(page, "findEntries");
    await search(page, "");
    const convert = await converter(page);
    await convert.show("あめ");
    await page.clock.runFor(60_000);
    await convert.accept("雨");
    await expect.poll(() => searches).toEqual([expect.stringContaining("雨")]);
  });

  test("does not take the Enter that ends a conversion in Safari for a choice", async ({
    page,
  }) => {
    await visit(page, "/2026-05-28");
    await search(page, "today");
    // Not marked as part of the conversion: Safari ends that first, and only the key code is left.
    await searchField(page).dispatchEvent("keydown", { key: "Enter", keyCode: 229 });
    await expect(searchField(page)).toBeFocused();
    await expect(page).toHaveURL("/2026-05-28");
  });

  test("goes on with older matches at the end of the list", async ({ app, page }) => {
    const dates = Array.from({ length: 55 }, (_, index) =>
      Temporal.PlainDate.from("2024-01-01").add({ days: index }).toString(),
    );
    await Promise.all(dates.map((date) => app.write(date, "かもめ")));
    await visit(page, "/2026-05-24");
    await search(page, "かもめ");
    await expect(matches(page)).toHaveCount(50);
    await matches(page).last().scrollIntoViewIfNeeded();
    await expect(matches(page)).toHaveCount(55);
  });

  test("says that it found nothing, or failed, and tries again", async ({ page }) => {
    await visit(page, "/2026-05-25");
    let isDown = true;
    await page.route(SEARCHES, (route) => (isDown ? route.abort() : route.continue()));
    await search(page, "nothing like this");
    const status = searchDialog(page).getByRole("status");
    await expect(status).toHaveText("Search failed. Trying again…");
    isDown = false;
    await expect(status).toHaveText("No entries contain this text.");
  });

  test("goes back to the editor when the open date is chosen", async ({ page }) => {
    await visit(page, "/2026-05-27");
    await dateButton(page).focus();
    await search(page, "2026-05-27");
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeFocused();
  });

  test("formats the entry, with the cursor back in the editor", async ({ app, page }) => {
    await app.write("2026-05-26", "*  one");
    await visit(page, "/2026-05-26");
    await dateButton(page).focus();
    await search(page, "format");
    await page.keyboard.press("Enter");
    await expect.poll(() => text(page)).toBe("* one\n");
    await expect(editor(page)).toBeFocused();
  });
});

test.describe("the address", () => {
  test("follows Back and Forward", async ({ app, page }) => {
    await app.write("2026-06-01", "first");
    await app.write("2026-06-02", "second");
    await visit(page, "/2026-06-01");
    await search(page, "2026-06-02");
    await page.keyboard.press("Enter");
    await expect.poll(() => text(page)).toBe("second");
    await page.goBack();
    await expect.poll(() => text(page)).toBe("first");
    await page.goForward();
    await expect.poll(() => text(page)).toBe("second");
  });

  for (const [what, at] of [
    ["today's date", `/${todayInTokyo()}`],
    ["a later date", "/2999-01-01"],
    ["a date that is none", "/2026-02-30"],
    ["a word", "/nonsense"],
    ["a longer path", "/a/b"],
  ] as const) {
    test(`with ${what} leads to today`, async ({ page }) => {
      await visit(page, at);
      await expect(page).toHaveURL("/");
    });
  }

  test("names the date in the header before the server answers", async ({ page }) => {
    await page.route(LOADS, () => {});
    await page.goto("/2026-06-03");
    await expect(dateButton(page)).toHaveText(formatIsoDate("2026-06-03"));
    await expect(waiting(page)).toBeVisible();
    await expect(dateButton(page)).not.toBeFocused();
  });
});

test.describe("while another date loads slowly", () => {
  test("the focus stays in the header, also after Back", async ({ page }) => {
    await visit(page, "/2026-06-04");
    const answers: Array<() => void> = [];
    await page.route(LOADS, async (route) => {
      await new Promise<void>((resolve) => {
        answers.push(resolve);
      });
      await route.continue();
    });
    await search(page, "2026-06-05");
    await page.keyboard.press("Enter");
    await waiting(page).waitFor();
    await expect(dateButton(page)).toBeFocused();
    await expect.poll(() => answers).toHaveLength(1);
    answers.pop()?.();
    await expect(editor(page)).toBeFocused();
    await page.goBack();
    await waiting(page).waitFor();
    await expect(dateButton(page)).toBeFocused();
  });
});

async function overMidnight(page: Page, today: string, at?: string) {
  await page.clock.setFixedTime(new Date(`${today}T14:59:00Z`));
  await visit(page, at);
  await page.clock.setFixedTime(new Date(`${today}T15:01:00Z`));
}

test.describe("a page that is left open over midnight", () => {
  test("stays on its day until the user goes to today", async ({ app, page }) => {
    await overMidnight(page, "2026-06-10");
    await page.keyboard.type("late");
    await expect.poll(() => app.body("2026-06-10")).toBe("late");
    await expect(dateButton(page)).toHaveText(formatIsoDate("2026-06-10"));
    await dateButton(page).click();
    await day(page, "2026-06-11").click();
    await expect(dateButton(page)).toHaveText(formatIsoDate("2026-06-11"));
    await expect.poll(() => text(page)).toBe("");
    await expect(page).toHaveURL("/");
    await expect(page).toHaveTitle("2026-06-11 – Uta");
  });

  test("leads to a conflict on the day that has ended", async ({ app, context, page }) => {
    await leaveDraft(context, "2026-06-12", "own");
    await app.write("2026-06-12", "other");
    await overMidnight(page, "2026-06-12", "/2026-06-01");
    await notice(page).getByRole("link").click();
    await expect(conflictNote(page)).toBeVisible();
    await expect(dateButton(page)).toHaveText(formatIsoDate("2026-06-12"));
  });

  test("leads to the day before by the calendar", async ({ page }) => {
    await overMidnight(page, "2026-06-20");
    await dateButton(page).click();
    await day(page, "2026-06-19").click();
    await expect(dateButton(page)).toHaveText(formatIsoDate("2026-06-19"));
    await expect(notice(page)).toBeEmpty();
  });
});
