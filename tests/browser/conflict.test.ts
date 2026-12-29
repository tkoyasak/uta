import type { BrowserContext } from "playwright-core";
import { describe, it } from "vite-plus/test";
import { editor, focused, leaveDraft, notice, text, useApp, visit } from "./app";

const app = useApp();

async function inConflict(
  date: string,
  {
    own = " own",
    other = "other",
    context,
  }: {
    own?: string;
    other?: string;
    context?: BrowserContext;
  } = {},
) {
  const page = await visit(context ?? (await app.device()), `/${date}`);
  await app.write(date, other);
  await page.keyboard.type(own);
  await page.locator(".conflict-note").waitFor();
  return page;
}

describe("a conflict", () => {
  it("shows both texts, and saves neither until the writer chooses", async ({ expect }) => {
    await app.write("2026-04-01", "base");
    const page = await inConflict("2026-04-01");
    expect(await page.getByRole("alert").textContent()).toContain("not being saved");
    expect(await notice(page).textContent()).toBe("Not saved: conflict");
    expect(await page.locator(".conflict-text").textContent()).toBe("other");
    expect(await text(page)).toBe("base own");
    await page.keyboard.type("!");
    await page.waitForTimeout(1500);
    expect(await app.body("2026-04-01")).toBe("other");
    await page.reload();
    await page.locator(".conflict-note").waitFor();
    expect(await text(page)).toBe("base own!");
  });

  it("ends with the own text, whose typing can still be undone", async ({ expect }) => {
    const page = await inConflict("2026-04-02", { own: "own" });
    await page.getByRole("button", { name: "Keep my text" }).click();
    await expect.poll(() => app.body("2026-04-02")).toBe("own");
    await page.locator(".conflict-note").waitFor({ state: "detached" });
    expect(await focused(page)).toContain("cm-content");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => app.body("2026-04-02")).toBe("");
  });

  it("ends with the other text, which undo does not take away", async ({ expect }) => {
    const other = "昨夜は雪が降っていた。傘は持っていた。";
    const page = await inConflict("2026-04-03", { own: "今朝は雨が降った。傘を忘れた。", other });
    await page.getByRole("button", { name: "Use the other text" }).click();
    await expect.poll(() => text(page)).toBe(other);
    expect(await focused(page)).toContain("cm-content");
    // More often than there is typing: how much one undo takes back depends on the speed.
    for (let times = 0; times < 5; times++) {
      await page.keyboard.press("ControlOrMeta+z");
    }
    expect(await text(page)).toBe(other);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  });

  it("does not let a button take a tap that was meant for the text", async ({ expect }) => {
    const context = await app.device();
    await context.clock.install();
    const page = await visit(context, "/2026-04-04");
    await app.write("2026-04-04", "other");
    await page.keyboard.type("own");
    await page.clock.runFor(1000);
    const keep = page.getByRole("button", { name: "Keep my text" });
    await keep.waitFor();
    expect(await keep.isDisabled()).toBe(true);
    await page.clock.runFor(800);
    await expect.poll(() => keep.isDisabled()).toBe(false);
  });

  it("marks what differs, and scrolls to it in the other text but not in the page", async ({
    expect,
  }) => {
    const lines = Array.from({ length: 200 }, (_, line) => `line ${line}`);
    await app.write("2026-04-05", lines.join("\n"));
    const other = lines.with(150, "changed").join("\n");
    const page = await inConflict("2026-04-05", { own: "\nown", other });
    const mark = page.locator(".conflict-text mark").first();
    await expect.poll(() => mark.textContent()).toBe("changed");
    const box = await page.locator(".conflict-text").boundingBox();
    const place = await mark.boundingBox();
    expect(place?.y).toBeGreaterThan(box?.y ?? 0);
    expect(place?.y).toBeLessThan((box?.y ?? 0) + (box?.height ?? 0));
    await page.keyboard.type(" and changed");
    await expect.poll(() => page.locator(".conflict-text mark").count()).toBeGreaterThan(1);
  });

  it("in a long entry is told in the header, which leads to the choice", async ({ expect }) => {
    await app.write("2026-04-06", "line\n".repeat(200));
    const context = await app.device({ viewport: { width: 390, height: 700 } });
    const page = await inConflict("2026-04-06", { context });
    await expect.poll(() => notice(page).textContent()).toBe("Not saved: conflict");
    const last = page.locator(".cm-line").last();
    const place = await last.boundingBox();
    await page.keyboard.type("!");
    expect(await last.boundingBox()).toEqual(place);
    const choices = page.locator(".conflict-side button");
    const inSight = () =>
      choices.evaluateAll((buttons) =>
        buttons.map((button) => {
          const { top, bottom } = button.getBoundingClientRect();
          return top >= 0 && bottom <= innerHeight;
        }),
      );
    expect(await inSight()).toEqual([false, false]);
    await notice(page).getByRole("button").click();
    await expect.poll(inSight).toEqual([true, true]);
    expect(await focused(page)).toBe("conflict-note");
  });

  it("on another date is named with a link, while the other drafts are saved", async ({
    expect,
  }) => {
    const context = await app.device();
    await leaveDraft(context, "2025-04-07", "own");
    await leaveDraft(context, "2025-04-08", "own");
    await app.write("2025-04-08", "other");
    const page = await visit(context, "/2026-04-07");
    await expect.poll(() => app.body("2025-04-07")).toBe("own");
    await expect.poll(() => notice(page).textContent()).toBe("Conflict on Apr 8, 2025");
    await notice(page).getByRole("link").click();
    await page.waitForURL("**/2025-04-08");
    await page.locator(".conflict-note").waitFor();
    expect(await text(page)).toBe("own");
    await editor(page).waitFor();
  });

  it("on today is reached at the address of today, not of its date", async ({ expect }) => {
    const context = await app.device();
    await leaveDraft(context, "", "own");
    await app.write("today", "other");
    const page = await visit(context, "/2026-04-10");
    await notice(page).getByRole("link").click();
    await page.locator(".conflict-note").waitFor();
    expect(new URL(page.url()).pathname).toBe("/");
  });
});
