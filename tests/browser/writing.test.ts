import type { Page } from "playwright-core";
import { describe, it } from "vite-plus/test";
import {
  LOADS,
  SAVES,
  comeBack,
  converter,
  cutOff,
  dateButton,
  editor,
  focused,
  loseReply,
  notice,
  text,
  useApp,
  visit,
} from "./app";

const app = useApp();

const switchAppAndBack = (page: Page) =>
  page.evaluate(() => {
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });

describe("typed text", () => {
  it("is saved by itself, and there after a reload with the cursor behind it", async ({
    expect,
  }) => {
    const page = await visit(await app.device());
    expect(await focused(page)).toContain("cm-content");
    await page.keyboard.type("今日は雨\nだった");
    await expect.poll(() => app.body("today")).toBe("今日は雨\nだった");
    await page.reload();
    await editor(page).waitFor();
    await page.keyboard.type("。");
    await expect.poll(() => app.body("today")).toBe("今日は雨\nだった。");
  });

  it("is saved when the tab closes right after it", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-01-01");
    await page.keyboard.type("last words");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-01")).toBe("last words");
  });

  it("is saved when the tab closes right after another date was opened", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-01-13");
    const isClosed = page.waitForEvent("close");
    await context.route(SAVES, async (route) => {
      await isClosed;
      await route.continue();
    });
    await page.keyboard.type("last words");
    await dateButton(page).click();
    await page.locator('.calendar-day:text-is("12")').click();
    await page.waitForURL("**/2026-01-12");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-13")).toBe("last words");
  });

  it("is saved when another date opens right after it, also while a second tab shows it", async ({
    expect,
  }) => {
    const context = await app.device();
    await visit(context, "/2026-01-02");
    const page = await visit(context, "/2026-01-02");
    await page.keyboard.type("last words");
    await dateButton(page).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect.poll(() => app.body("2026-01-02")).toBe("last words");
  });

  it.for(["Back", "the calendar"])(
    "shows when %s leads to it again before the other date has loaded",
    async (way, { expect }) => {
      const date = way === "Back" ? "2026-01-20" : "2026-01-21";
      const context = await app.device();
      // The calendar leads to an address without the slash. The router then takes another way.
      const page = await visit(context, way === "Back" ? `/${date}` : `/${date}/`);
      await page.keyboard.type("typed");
      await expect.poll(() => app.body(date)).toBe("typed");
      await context.route(LOADS, (route) =>
        route.request().url().includes("2026-01-10") ? undefined : route.continue(),
      );
      await dateButton(page).click();
      await page.locator('.calendar-day:text-is("10")').click();
      await page.waitForURL("**/2026-01-10");
      await page.locator(".page-waiting").waitFor();
      if (way === "Back") {
        await page.goBack();
      } else {
        await dateButton(page).click();
        await page.locator(`.calendar-day:text-is("${date.slice(-2)}")`).click();
      }
      await editor(page).waitFor();
      expect(await text(page)).toBe("typed");
      await page.keyboard.type(" on");
      await expect.poll(() => app.body(date)).toBe("typed on");
      expect(await notice(page).textContent()).toBe("");
    },
  );

  it("comes back from the device if its save never arrived", async ({ expect }) => {
    const context = await app.device();
    const page = await visit(context, "/2026-01-03");
    await cutOff(page);
    await page.keyboard.type("not sent");
    await page.close();
    expect(await app.body("2026-01-03")).toBe("");
    expect(await text(await visit(context, "/2026-01-03"))).toBe("not sent");
    await expect.poll(() => app.body("2026-01-03")).toBe("not sent");
  });

  it("is in no conflict with a save whose reply was lost", async ({ expect }) => {
    const context = await app.device();
    await context.route(SAVES, loseReply, { times: 1 });
    const page = await visit(context, "/2026-01-04");
    await page.keyboard.type("one");
    await expect.poll(() => app.body("2026-01-04")).toBe("one");
    await page.keyboard.type(" two");
    await expect.poll(() => app.body("2026-01-04")).toBe("one two");
    expect(await notice(page).textContent()).toBe("");
  });

  it("of a long entry is saved although an earlier save never got an answer", async ({
    expect,
  }) => {
    const long = "あ".repeat(12_000);
    await app.write("2026-01-11", long);
    const context = await app.device();
    await context.clock.install();
    const page = await visit(context, "/2026-01-11");
    await switchAppAndBack(page);
    await context.route(SAVES, () => {}, { times: 1 });
    await page.keyboard.type("!");
    await page.clock.runFor(1000);
    await page.clock.runFor(11_000);
    await expect.poll(() => app.body("2026-01-11")).toBe(`${long}!`);
  });

  it("of a long entry is saved when the tab closes while an earlier save is on its way", async ({
    expect,
  }) => {
    const long = "あ".repeat(12_000);
    await app.write("2026-01-12", long);
    const context = await app.device();
    const page = await visit(context, "/2026-01-12");
    await context.route(SAVES, () => {}, { times: 1 });
    const isSaving = page.waitForRequest(SAVES);
    await page.keyboard.type("!");
    await isSaving;
    await page.keyboard.type("!");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-12")).toBe(`${long}!!`);
  });

  it("goes from one tab to the other without a question", async ({ expect }) => {
    const context = await app.device();
    const one = await visit(context, "/2026-01-05");
    const other = await visit(context, "/2026-01-05");
    await one.keyboard.type("one");
    await expect.poll(() => app.body("2026-01-05")).toBe("one");
    await comeBack(other);
    await expect.poll(() => text(other)).toBe("one");
    await other.keyboard.type("other ");
    await expect.poll(() => app.body("2026-01-05")).toContain("other");
    expect(await notice(other).textContent()).toBe("");
  });

  it("stays through a lost connection, which the page tells after 30 seconds", async ({
    expect,
  }) => {
    const context = await app.device();
    await context.clock.install();
    const page = await visit(context, "/2026-01-06");
    let isDown = true;
    await context.route(SAVES, (route) => (isDown ? route.abort() : route.continue()));
    await page.keyboard.type("without a connection");
    const place = await page.locator(".cm-line").first().boundingBox();
    await page.clock.runFor(20_000);
    expect(await notice(page).textContent()).toBe("");
    await page.clock.runFor(15_000);
    await expect.poll(() => notice(page).textContent()).toBe("Not saved. Retrying…");
    expect(await page.locator(".cm-line").first().boundingBox()).toEqual(place);
    isDown = false;
    await expect
      .poll(async () => {
        await page.clock.runFor(5000);
        return app.body("2026-01-06");
      })
      .toBe("without a connection");
    await expect.poll(() => notice(page).textContent()).toBe("");
  });

  it.for([
    ["no storage", "2026-01-07", "missing"],
    ["a storage that throws", "2026-01-08", "refused"],
  ] as const)("is saved in a browser with %s", async ([, date, storage], { expect }) => {
    const context = await app.device();
    await context.addInitScript((kind) => {
      Object.defineProperty(window, "localStorage", {
        get() {
          if (kind === "refused") {
            throw new DOMException("Denied", "SecurityError");
          }
          return undefined;
        },
      });
    }, storage);
    const errors: Array<string> = [];
    context.on("weberror", (error) => errors.push(error.error().message));
    const page = await visit(context, `/${date}`);
    await page.keyboard.type("text");
    await expect.poll(() => app.body(date)).toBe("text");
    expect(errors).toEqual([]);
  });
});

describe("a text of the server", () => {
  it("shows when the page comes back, and undo does not take it away", async ({ expect }) => {
    await app.write("2026-02-01", "one\n");
    const page = await visit(await app.device(), "/2026-02-01");
    await page.keyboard.type("two");
    await expect.poll(() => app.body("2026-02-01")).toBe("one\ntwo");
    const other = "a tower, one more, and two words";
    await app.write("2026-02-01", other);
    await comeBack(page);
    await expect.poll(() => text(page)).toBe(other);
    // More often than there is typing: how much one undo takes back depends on the speed.
    for (let times = 0; times < 5; times++) {
      await page.keyboard.press("ControlOrMeta+z");
    }
    expect(await text(page)).toBe(other);
    await page.keyboard.type("!");
    await expect.poll(() => app.body("2026-02-01")).toContain("!");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => app.body("2026-02-01")).toBe(other);
  });

  it("waits for the end of a conversion", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-02-02");
    const convert = await converter(page);
    await convert.show("か");
    await app.write("2026-02-02", "from the Mac");
    await comeBack(page);
    await page.waitForTimeout(2000);
    expect(await text(page)).toBe("か");
    expect(await app.body("2026-02-02")).toBe("from the Mac");
    await convert.show("");
    await expect.poll(() => text(page)).toBe("from the Mac");
  });
});

describe("a conversion", () => {
  it("is saved only once it has ended", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-02-03");
    const convert = await converter(page);
    await convert.show("にほん");
    await page.waitForTimeout(1500);
    expect(await app.body("2026-02-03")).toBe("");
    await convert.accept("日本");
    await expect.poll(() => app.body("2026-02-03")).toBe("日本");
    expect(await text(page)).toBe("日本");
  });

  it("is over when the focus leaves the editor, also if the browser does not say so", async ({
    expect,
  }) => {
    const context = await app.device();
    await context.addInitScript(() => {
      addEventListener(
        "compositionend",
        (event) => event.isTrusted && event.stopImmediatePropagation(),
        { capture: true },
      );
    });
    const page = await visit(context, "/2026-02-04");
    await (await converter(page)).show("にほん");
    await dateButton(page).focus();
    await expect.poll(() => app.body("2026-02-04")).toBe("にほん");
  });
});

// What became of each Mod-S: the browser opens its dialog unless the page prevents it.
const watchSaveKeys = (page: Page) =>
  page.evaluate(() => {
    addEventListener("keydown", (event) => {
      if (event.key === "s") {
        document.body.dataset["saveKeys"] =
          `${document.body.dataset["saveKeys"] ?? ""}${event.defaultPrevented ? "kept " : "lost "}`;
      }
    });
  });
const saveKeys = (page: Page) => page.evaluate(() => document.body.dataset["saveKeys"]);

describe("the editor", () => {
  it("keeps the cursor out from under the header", async ({ expect }) => {
    await app.write("2026-03-01", Array.from({ length: 80 }, (_, line) => `${line}`).join("\n"));
    const page = await visit(await app.device(), "/2026-03-01");
    for (let line = 0; line < 60; line++) {
      await page.keyboard.press("ArrowUp");
    }
    const header = await page.locator(".bar").boundingBox();
    const top = await page.evaluate(
      () => getSelection()?.getRangeAt(0).getBoundingClientRect().top ?? 0,
    );
    expect(top).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0));
  });

  it("leaves the keys of code editors to the browser", async ({ expect }) => {
    const page = await visit(await app.device(), "/2026-03-02");
    await page.keyboard.type("  - one");
    for (const key of [
      "ControlOrMeta+BracketLeft",
      "ControlOrMeta+BracketRight",
      "ControlOrMeta+Slash",
      "ControlOrMeta+Shift+KeyK",
      "Alt+ArrowUp",
    ]) {
      await page.keyboard.press(key);
    }
    expect(await text(page)).toBe("  - one");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("two");
    expect(await text(page)).toBe("  - one\ntwo");
  });

  it("formats with Mod-S, which one undo takes back, and no save dialog opens", async ({
    expect,
  }) => {
    await app.write("2026-03-03", "*  one\n# two");
    const page = await visit(await app.device(), "/2026-03-03");
    await watchSaveKeys(page);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => text(page)).toBe("* one\n\n# two\n");
    await page.keyboard.press("ControlOrMeta+z");
    expect(await text(page)).toBe("*  one\n# two");
    await page.keyboard.press("ControlOrMeta+k");
    await page.locator(".search-input").waitFor();
    await page.keyboard.press("ControlOrMeta+s");
    expect(await saveKeys(page)).toBe("kept kept ");
  });

  it("says for a while that it could not format, and leaves the text", async ({ expect }) => {
    await app.write("2026-03-04", "*  one");
    const context = await app.device();
    await context.clock.install();
    await context.route("**/*.wasm", (route) => route.abort());
    const page = await visit(context, "/2026-03-04");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => notice(page).textContent()).toBe("Couldn’t format.");
    expect(await text(page)).toBe("*  one");
    await page.clock.runFor(7000);
    await expect.poll(() => notice(page).textContent()).toBe("");
  });
});
