import type { BrowserContext, Locator, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { digits } from "../support/digits";
import { comeBack, loseReply, notice, startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

/** Whether all of `part` is in the window. */
const inSight = (part: Locator) =>
  part.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  });

const drafts = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("uta:draft:")));

/** A page with a conflict on `date`: it typed " mine" after "theirs" replaced "base". */
async function conflicted(context: BrowserContext, date: string) {
  await app.write(date, "base");
  const page = await visit(context, app, `/${date}`);
  await app.write(date, "theirs");
  await page.keyboard.type(" mine");
  await page.getByRole("alert").waitFor();
  return page;
}

describe("a conflict", () => {
  it("says so, shows both texts, and saves neither until the writer chooses", async () => {
    const context = await app.device();
    const page = await conflicted(context, "2026-02-01");
    expect(await page.getByRole("alert").textContent()).toContain("changed elsewhere");
    expect(await page.locator(".conflict-text").textContent()).toBe("theirs");
    await page.keyboard.type(", still typing");
    expect(await text(page)).toBe("base mine, still typing");
    expect(await app.body("2026-02-01")).toBe("theirs");
  });

  it("does not let a button take a tap that was meant for the text", async () => {
    const context = await app.device();
    await context.clock.install();
    await app.write("2026-02-02", "base");
    const page = await visit(context, app, "/2026-02-02");
    await app.write("2026-02-02", "theirs");
    await page.keyboard.type(" mine");
    await page.clock.runFor(1500);
    const keep = page.getByRole("button", { name: "Keep my text" });
    await keep.waitFor();
    expect(await keep.isDisabled()).toBe(true);
    await page.clock.runFor(1000);
    await expect.poll(() => keep.isDisabled()).toBe(false);
  });

  it("is told in the header of a long entry, without moving the text, and leads to the choice", async () => {
    const context = await app.device({ viewport: { width: 390, height: 700 } });
    const long = Array.from({ length: 60 }, (_, line) => `line ${line}`).join("\n");
    await app.write("2026-02-10", long);
    const page = await visit(context, app, "/2026-02-10");
    await app.write("2026-02-10", "theirs");
    await page.keyboard.type(" mine");
    const warning = notice(page).getByRole("button", { name: "Not saved: changed elsewhere" });
    await warning.waitFor();
    const last = page.locator(".cm-line").last();
    const place = await last.boundingBox();
    await page.keyboard.type("!");
    expect((await last.boundingBox())?.y).toBe(place?.y);
    const keep = page.getByRole("button", { name: "Keep my text" });
    expect(await inSight(keep)).toBe(false);
    await warning.click();
    await expect.poll(() => inSight(keep)).toBe(true);
    expect(await inSight(page.getByRole("button", { name: "Use the other text" }))).toBe(true);
  });

  it("saves the writer's text when told to keep it, and their typing can still be undone", async () => {
    const context = await app.device();
    const page = await conflicted(context, "2026-02-03");
    await page.getByRole("button", { name: "Keep my text" }).click();
    await expect.poll(() => app.body("2026-02-03")).toBe("base mine");
    await expect.poll(() => page.getByRole("alert").count()).toBe(0);
    await expect.poll(() => drafts(page)).toEqual([]);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await text(page)).toBe("base");
    await expect.poll(() => app.body("2026-02-03")).toBe("base");
  });

  it("loads the other text when told to, and undo does not take that back", async () => {
    const context = await app.device();
    const page = await conflicted(context, "2026-02-04");
    await page.getByRole("button", { name: "Use the other text" }).click();
    await expect.poll(() => text(page)).toBe("theirs");
    expect(await drafts(page)).toEqual([]);
    for (let step = 0; step < 4; step++) {
      await page.keyboard.press("ControlOrMeta+z");
    }
    expect(await text(page)).toBe("theirs");
    expect(await app.body("2026-02-04")).toBe("theirs");
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" and on");
    await expect.poll(() => app.body("2026-02-04")).toBe("theirs and on");
  });

  it("shows the first difference of a long other text without scrolling the page", async () => {
    const context = await app.device({ viewport: { width: 390, height: 844 } });
    const marking = Promise.withResolvers<void>();
    await context.route("**/assets/diff-*.js", async (route) => {
      await marking.promise;
      await route.continue();
    });
    const lines = Array.from({ length: 60 }, (_, line) => `line ${line}`).join("\n");
    await app.write("2026-02-11", lines);
    const page = await visit(context, app, "/2026-02-11");
    await app.write("2026-02-11", lines.replace("line 40\n", "the difference\n"));
    await page.keyboard.type(" mine");
    await page.getByRole("alert").waitFor();
    const scrolled = await page.evaluate(() => scrollY);
    marking.resolve();
    const box = page.locator(".conflict-text");
    await expect
      .poll(() =>
        box.evaluate((element) => {
          const frame = element.getBoundingClientRect();
          const first = element.querySelector(".conflict-differs")?.getBoundingClientRect();
          return first !== undefined && first.top >= frame.top && first.bottom <= frame.bottom;
        }),
      )
      .toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  });

  it("marks where the other text differs", async () => {
    const context = await app.device();
    await app.write("2026-02-05", "one two three\n");
    const page = await visit(context, app, "/2026-02-05");
    await app.write("2026-02-05", "one 2 three\n");
    await page.keyboard.type("four");
    const marks = () => page.locator(".conflict-differs").allTextContents();
    await expect.poll(marks).toEqual(["2", ""]);
    for (const _ of "four") {
      await page.keyboard.press("Backspace");
    }
    await expect.poll(marks).toEqual(["2"]);
  });

  it("does not compare two long texts again for each key", async () => {
    await app.write("2026-02-12", digits(1, 10_000));
    const page = await visit(await app.device(), app, "/2026-02-12");
    await app.write("2026-02-12", digits(2, 10_000));
    await page.keyboard.type("mine");
    await page.locator(".conflict-differs").first().waitFor();
    const busy = await page.evaluateHandle(() => {
      const tasks: Array<number> = [];
      const observer = new PerformanceObserver((list) => {
        tasks.push(...list.getEntries().map(({ duration }) => duration));
      });
      // Tasks of 50 ms or more: a comparison of these texts takes that long at least.
      observer.observe({ type: "longtask" });
      return tasks;
    });
    await page.keyboard.type("twenty more letters.");
    // Until the comparison after the last key, so that all of them have been reported.
    await expect.poll(() => busy.evaluate((tasks) => tasks.length)).toBeGreaterThan(0);
    expect(await busy.evaluate((tasks) => tasks.length)).toBeLessThan(10);
  });

  it("is found again by a page that opens the date later", async () => {
    const context = await app.device();
    await (await conflicted(context, "2026-02-06")).close();
    const page = await visit(context, app, "/2026-02-06");
    await page.getByRole("alert").waitFor();
    expect(await text(page)).toBe("base mine");
  });
});

describe("a reply that was lost", () => {
  it("is no conflict with the writer's next save", async () => {
    const context = await app.device();
    let lose = true;
    await context.route("**/api/entries/*", async (route) => {
      return route.request().method() === "PUT" && lose ? loseReply(route) : route.continue();
    });
    await app.write("2026-02-07", "base");
    const page = await visit(context, app, "/2026-02-07");
    await page.keyboard.type(" one");
    await expect.poll(() => app.body("2026-02-07")).toBe("base one");
    await page.keyboard.type(" two");
    lose = false;
    await expect.poll(() => app.body("2026-02-07"), { timeout: 15_000 }).toBe("base one two");
    await expect.poll(() => drafts(page)).toEqual([]);
    expect(await page.getByRole("alert").count()).toBe(0);
  });

  it("is no conflict after the page was closed in between", async () => {
    const context = await app.device();
    await context.route("**/api/entries/*", async (route) => {
      return route.request().method() === "PUT" ? loseReply(route) : route.continue();
    });
    await app.write("2026-02-08", "base");
    const first = await visit(context, app, "/2026-02-08");
    await first.keyboard.type(" one");
    await expect.poll(() => app.body("2026-02-08")).toBe("base one");
    expect(await drafts(first)).toEqual(["uta:draft:2026-02-08"]);
    await first.close();
    await context.unrouteAll();
    const page = await visit(context, app, "/2026-02-08");
    await expect.poll(() => drafts(page)).toEqual([]);
    expect(await text(page)).toBe("base one");
    expect(await page.getByRole("alert").count()).toBe(0);
  });
});

describe("two tabs on one date", () => {
  it("pass the text to each other without a question", async () => {
    const context = await app.device();
    await app.write("2026-02-09", "base");
    const first = await visit(context, app, "/2026-02-09");
    const second = await visit(context, app, "/2026-02-09");

    await first.keyboard.type(", first");
    await expect.poll(() => app.body("2026-02-09")).toBe("base, first");
    await comeBack(second);
    await expect.poll(() => text(second)).toBe("base, first");
    await second.keyboard.press("ControlOrMeta+End");
    await second.keyboard.type(", second");
    await expect.poll(() => app.body("2026-02-09")).toBe("base, first, second");
    await comeBack(first);
    await expect.poll(() => text(first)).toBe("base, first, second");
    expect(await first.getByRole("alert").count()).toBe(0);
    expect(await second.getByRole("alert").count()).toBe(0);
  });
});
