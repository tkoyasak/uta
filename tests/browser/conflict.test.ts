import type { Page } from "@playwright/test";
import {
  comeBack,
  conflictNote,
  editor,
  expect,
  leaveDraft,
  notice,
  requestsTo,
  test as base,
  text,
  visit,
} from "./app";

const test = base.extend<{
  inConflict: (date: string, texts?: { own?: string; other?: string }) => Promise<void>;
}>({
  inConflict: async ({ app, page }, use) => {
    await use(async (date, { own = " own", other = "other" } = {}) => {
      await visit(page, `/${date}`);
      await app.write(date, other);
      await page.keyboard.type(own);
      await conflictNote(page).waitFor();
    });
  },
});

const otherText = (page: Page) => page.getByRole("region", { name: "The other text" });
const marks = (page: Page) => otherText(page).locator("mark");

test.describe("a conflict", () => {
  test("shows both texts, and saves neither until the user chooses", async ({
    app,
    page,
    inConflict,
  }) => {
    await page.clock.install();
    await app.write("2026-04-01", "base");
    await inConflict("2026-04-01");
    await expect(conflictNote(page)).toContainText("not being saved");
    await expect(notice(page)).toHaveText("Not saved: conflict");
    await expect(otherText(page).getByText("other", { exact: true })).toBeVisible();
    expect(await text(page)).toBe("base own");
    const saves = requestsTo(page, "saveText");
    await page.keyboard.type("!");
    await page.clock.runFor(60_000);
    expect(await app.body("2026-04-01")).toBe("other");
    expect(saves).toEqual([]);
    await page.reload();
    await expect(conflictNote(page)).toBeVisible();
    expect(await text(page)).toBe("base own!");
  });

  test("ends with the own text, whose typing can still be undone", async ({
    app,
    page,
    inConflict,
  }) => {
    await inConflict("2026-04-02", { own: "own" });
    await page.getByRole("button", { name: "Keep my text" }).click();
    await expect.poll(() => app.body("2026-04-02")).toBe("own");
    await expect(conflictNote(page)).toBeHidden();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => app.body("2026-04-02")).toBe("");
  });

  test("ends with the other text, which undo does not take away", async ({ page, inConflict }) => {
    const other = "昨夜は雪が降っていた。傘は持っていた。";
    await inConflict("2026-04-03", { own: "今朝は雨が降った。傘を忘れた。", other });
    await page.getByRole("button", { name: "Use the other text" }).click();
    await expect.poll(() => text(page)).toBe(other);
    await expect(editor(page)).toBeFocused();
    // More often than there is typing: how much one undo takes back depends on the speed.
    for (let times = 0; times < 5; times++) {
      await page.keyboard.press("ControlOrMeta+z");
    }
    expect(await text(page)).toBe(other);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  });

  test("does not let a button take a tap that was meant for the text", async ({ app, page }) => {
    await page.clock.install();
    await visit(page, "/2026-04-04");
    await app.write("2026-04-04", "other");
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.keyboard.type("own");
    await page.clock.runFor(1000);
    const keep = page.getByRole("button", { name: "Keep my text" });
    await expect(keep).toBeDisabled();
    await page.clock.runFor(799);
    await expect(keep).toBeDisabled();
    await page.clock.runFor(1);
    await expect(keep).toBeEnabled();
  });

  test("does not let a button give up a text that has only just appeared", async ({
    app,
    page,
    inConflict,
  }) => {
    await page.clock.install();
    await inConflict("2026-04-09");
    const keep = page.getByRole("button", { name: "Keep my text" });
    await page.clock.runFor(800);
    await expect(keep).toBeEnabled();
    await page.clock.pauseAt(Date.now() + 60_000);
    await app.write("2026-04-09", "newer");
    await comeBack(page);
    await expect(keep).toBeDisabled();
    await page.clock.runFor(799);
    await expect(otherText(page)).toContainText("newer");
    await expect(keep).toBeDisabled();
    await page.clock.runFor(1);
    await expect(keep).toBeEnabled();
  });

  test("marks what differs, and scrolls to it in the other text but not in the page", async ({
    app,
    page,
    inConflict,
  }) => {
    // Not a wide one: there the two texts are side by side, and only the page scrolls.
    await page.setViewportSize({ width: 390, height: 700 });
    const lines = Array.from({ length: 200 }, (_, line) => `line ${line}`);
    await app.write("2026-04-05", lines.join("\n"));
    const other = lines.with(150, "changed").join("\n");
    await inConflict("2026-04-05", { own: "\nown", other });
    const mark = marks(page).first();
    await expect(mark).toHaveText("changed");
    await expect(mark).not.toBeInViewport();
    await otherText(page).getByRole("heading").scrollIntoViewIfNeeded();
    await expect(mark).toBeInViewport();
    const before = await marks(page).count();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.type("changed ");
    await expect.poll(() => marks(page).count()).toBeGreaterThan(before);
  });

  test("in a long entry is told in the header, which leads to the choice", async ({
    app,
    page,
    inConflict,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await app.write("2026-04-06", "line\n".repeat(200));
    await inConflict("2026-04-06");
    await expect(notice(page)).toHaveText("Not saved: conflict");
    const last = page.locator(".cm-line").last();
    const place = await last.boundingBox();
    await page.keyboard.type("!");
    expect(await last.boundingBox()).toEqual(place);
    const choices = [
      page.getByRole("button", { name: "Use the other text" }),
      page.getByRole("button", { name: "Keep my text" }),
    ];
    for (const choice of choices) {
      await expect(choice).not.toBeInViewport();
    }
    await notice(page).getByRole("button").click();
    for (const choice of choices) {
      await expect(choice).toBeInViewport({ ratio: 1 });
    }
    await expect(conflictNote(page)).toBeFocused();
  });

  test("of the texts of two tabs is shown too, also once one of the tabs is closed", async ({
    app,
    context,
    page,
  }) => {
    await visit(page, "/2026-04-08");
    await leaveDraft(context, "2026-04-08", "own");
    await page.keyboard.type("other");
    await conflictNote(page).waitFor();
    expect(await text(page)).toBe("other");
    await expect(otherText(page)).toContainText("own");
    await page.getByRole("button", { name: "Use the other text" }).click();
    await expect.poll(() => app.body("2026-04-08")).toBe("own");
    await expect(conflictNote(page)).toBeHidden();
    await expect(notice(page)).toBeEmpty();
  });

  test("on another date is named with a link, while the other drafts are saved", async ({
    app,
    context,
    page,
  }) => {
    await leaveDraft(context, "2025-04-07", "own");
    await leaveDraft(context, "2025-04-08", "own");
    await app.write("2025-04-08", "other");
    await visit(page, "/2026-04-07");
    await expect.poll(() => app.body("2025-04-07")).toBe("own");
    await expect(notice(page)).toHaveText("Conflict on Apr 8, 2025");
    await notice(page).getByRole("link").click();
    await expect(page).toHaveURL("/2025-04-08");
    await conflictNote(page).waitFor();
    expect(await text(page)).toBe("own");
  });

  test("on today is reached at the address of today, not of its date", async ({
    app,
    context,
    page,
  }) => {
    await leaveDraft(context, "", "own");
    await app.write("today", "other");
    await visit(page, "/2026-04-10");
    await notice(page).getByRole("link").click();
    await conflictNote(page).waitFor();
    await expect(page).toHaveURL("/");
  });
});
