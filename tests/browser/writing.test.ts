import type { Page } from "@playwright/test";
import {
  ALL,
  LOADS,
  SAVES,
  comeBack,
  converter,
  cutOff,
  dateButton,
  day,
  editor,
  expect,
  leaveDraft,
  loseReply,
  notice,
  requestsTo,
  searchField,
  test,
  text,
  visit,
  waiting,
} from "./app";

const become = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);

async function switchAppAndBack(page: Page) {
  await become(page, "hidden");
  await become(page, "visible");
}

test.describe("typed text", () => {
  test("is saved by itself, and there after a reload with the cursor behind it", async ({
    app,
    page,
  }) => {
    await visit(page);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("今日は雨\nだった");
    await expect.poll(() => app.body("today")).toBe("今日は雨\nだった");
    await page.reload();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("。");
    await expect.poll(() => app.body("today")).toBe("今日は雨\nだった。");
  });

  test("is saved at once when the user switches to another app", async ({ app, page }) => {
    await page.clock.install();
    await visit(page, "/2026-01-14");
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.keyboard.type("last words");
    await become(page, "hidden");
    await expect.poll(() => app.body("2026-01-14")).toBe("last words");
  });

  test("of a very long entry is saved at once too", async ({ app, page }) => {
    // Not shorter: up to 64 KiB, a request may outlive its page, and takes another way.
    const long = "あ".repeat(30_000);
    await app.write("2026-01-19", long);
    await page.clock.install();
    await visit(page, "/2026-01-19");
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.keyboard.type("!");
    await become(page, "hidden");
    await expect.poll(() => app.body("2026-01-19")).toBe(`${long}!`);
  });

  test("is saved when the tab closes right after it", async ({ app, page }) => {
    await visit(page, "/2026-01-01");
    await page.keyboard.type("last words");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-01")).toBe("last words");
  });

  test("is saved when the tab closes right after another date was opened", async ({
    app,
    context,
    page,
  }) => {
    await visit(page, "/2026-01-13");
    const isClosed = page.waitForEvent("close");
    await context.route(SAVES, async (route) => {
      await isClosed;
      await route.continue();
    });
    await page.keyboard.type("last words");
    await dateButton(page).click();
    await day(page, "2026-01-12").click();
    await expect(page).toHaveURL("/2026-01-12");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-13")).toBe("last words");
  });

  test("is saved when another date opens right after it, also while a second tab shows it", async ({
    app,
    context,
    page,
  }) => {
    await visit(await context.newPage(), "/2026-01-02");
    await visit(page, "/2026-01-02");
    await page.keyboard.type("last words");
    await dateButton(page).click();
    await day(page, "2026-01-01").click();
    await expect.poll(() => app.body("2026-01-02")).toBe("last words");
  });

  for (const way of ["Back", "the calendar"]) {
    test(`shows when ${way} leads to it again before the other date has loaded`, async ({
      app,
      page,
    }) => {
      const date = "2026-01-20";
      // The calendar leads to an address without the slash. The router then takes another way.
      await visit(page, way === "Back" ? `/${date}` : `/${date}/`);
      await page.keyboard.type("typed");
      await expect.poll(() => app.body(date)).toBe("typed");
      await page.route(LOADS, (route) =>
        route.request().url().includes("2026-01-10") ? undefined : route.continue(),
      );
      await dateButton(page).click();
      await day(page, "2026-01-10").click();
      await expect(page).toHaveURL("/2026-01-10");
      await expect(waiting(page)).toBeVisible();
      if (way === "Back") {
        await page.goBack();
      } else {
        await dateButton(page).click();
        await day(page, date).click();
      }
      await expect(editor(page)).toBeFocused();
      expect(await text(page)).toBe("typed");
      await page.keyboard.type(" on");
      await expect.poll(() => app.body(date)).toBe("typed on");
      await expect(notice(page)).toBeEmpty();
    });
  }

  test("comes back from the device if its save never arrived", async ({ app, context, page }) => {
    await leaveDraft(context, "2026-01-03", "not sent");
    expect(await app.body("2026-01-03")).toBe("");
    await visit(page, "/2026-01-03");
    expect(await text(page)).toBe("not sent");
    await expect.poll(() => app.body("2026-01-03")).toBe("not sent");
  });

  test("comes back also while another tab waits for the answer to its save", async ({
    app,
    context,
    page,
  }) => {
    await leaveDraft(context, "2026-01-08", "not sent");
    const other = await context.newPage();
    await other.route(SAVES, () => {});
    const isSending = other.waitForRequest(SAVES);
    await visit(other, "/2026-01-09");
    await isSending;
    await page.goto("/2026-01-08");
    // Not the usual 10 seconds: the other tab gives up by then.
    await expect(editor(page)).toHaveText("not sent", { timeout: 7000 });
    await expect.poll(() => app.body("2026-01-08")).toBe("not sent");
  });

  test("is in no conflict with a save whose reply was lost", async ({ app, page }) => {
    await page.route(SAVES, loseReply, { times: 1 });
    await visit(page, "/2026-01-04");
    await page.keyboard.type("one");
    await expect.poll(() => app.body("2026-01-04")).toBe("one");
    await page.keyboard.type(" two");
    await expect.poll(() => app.body("2026-01-04")).toBe("one two");
    await expect(notice(page)).toBeEmpty();
  });

  test("of a long entry is saved although an earlier save never got an answer", async ({
    app,
    page,
  }) => {
    const long = "あ".repeat(12_000);
    await app.write("2026-01-11", long);
    await page.clock.install();
    await visit(page, "/2026-01-11");
    await page.keyboard.type("?");
    await switchAppAndBack(page);
    await expect.poll(() => app.body("2026-01-11")).toBe(`${long}?`);
    await page.route(SAVES, () => {}, { times: 1 });
    await page.keyboard.type("!");
    await page.clock.runFor(1000);
    await page.clock.runFor(11_000);
    await expect.poll(() => app.body("2026-01-11")).toBe(`${long}?!`);
  });

  test("of a long entry is saved when the tab closes while an earlier save is on its way", async ({
    app,
    context,
    page,
  }) => {
    const long = "あ".repeat(12_000);
    await app.write("2026-01-12", long);
    await visit(page, "/2026-01-12");
    await context.route(SAVES, () => {}, { times: 1 });
    const isSaving = page.waitForRequest(SAVES);
    await page.keyboard.type("!");
    await isSaving;
    await page.keyboard.type("!");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-12")).toBe(`${long}!!`);
  });

  test("goes from one tab to the other without a question", async ({ app, context, page }) => {
    const other = await context.newPage();
    await visit(page, "/2026-01-05");
    await visit(other, "/2026-01-05");
    await page.keyboard.type("one");
    await expect.poll(() => app.body("2026-01-05")).toBe("one");
    await comeBack(other);
    await expect.poll(() => text(other)).toBe("one");
    await other.keyboard.type("other ");
    await expect.poll(() => app.body("2026-01-05")).toContain("other");
    await expect(notice(other)).toBeEmpty();
  });

  test("in another tab shows as soon as the user comes back, before the server answers", async ({
    app,
    context,
    page,
  }) => {
    await visit(page, "/2026-01-15");
    const other = await context.newPage();
    await visit(other, "/2026-01-15");
    await cutOff(other);
    await other.keyboard.type("one ");
    let answer!: () => void;
    const isAnswered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(ALL, async (route) => {
      await isAnswered;
      await route.continue();
    });
    await comeBack(page);
    await expect.poll(() => text(page)).toBe("one ");
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("two");
    answer();
    await expect.poll(() => app.body("2026-01-15")).toBe("one two");
    await expect(notice(page)).toBeEmpty();
  });

  test("stays through a lost connection, which the page tells after 30 seconds", async ({
    app,
    page,
  }) => {
    await page.clock.install();
    await visit(page, "/2026-01-06");
    let isDown = true;
    await page.route(SAVES, (route) => (isDown ? route.abort() : route.continue()));
    await page.keyboard.type("without a connection");
    const line = page.locator(".cm-line").first();
    const place = await line.boundingBox();
    await page.clock.runFor(20_000);
    await expect(notice(page)).toBeEmpty();
    await page.clock.runFor(15_000);
    await expect(notice(page)).toHaveText("Not saved. Retrying…");
    expect(await line.boundingBox()).toEqual(place);
    isDown = false;
    await expect
      .poll(async () => {
        await page.clock.runFor(5000);
        return app.body("2026-01-06");
      })
      .toBe("without a connection");
    await expect(notice(page)).toBeEmpty();
  });

  test("is told as not saved also if its date is closed again", async ({ app, page }) => {
    await page.clock.install();
    await visit(page, "/2026-01-16");
    let isDown = true;
    await page.route(SAVES, (route) => (isDown ? route.abort() : route.continue()));
    await page.keyboard.type("without a connection");
    await dateButton(page).click();
    await day(page, "2026-01-17").click();
    await expect(dateButton(page)).toHaveText(/^2026-01-17/);
    await expect(notice(page)).toBeEmpty();
    await page.clock.runFor(35_000);
    await expect(notice(page)).toHaveText("Not saved. Retrying…");
    isDown = false;
    await expect
      .poll(async () => {
        await page.clock.runFor(5000);
        return app.body("2026-01-16");
      })
      .toBe("without a connection");
    await expect(notice(page)).toBeEmpty();
  });

  for (const [storage, get] of [
    ["no storage", () => undefined],
    [
      "a storage that throws",
      () => {
        throw new DOMException("Denied", "SecurityError");
      },
    ],
  ] as const) {
    test(`is saved in a browser with ${storage}`, async ({ app, page }) => {
      await page.addInitScript(`Object.defineProperty(window, "localStorage", { get: ${get} });`);
      const errors: Array<string> = [];
      page.on("pageerror", ({ message }) => errors.push(message));
      await visit(page, "/2026-01-07");
      await page.keyboard.type("text");
      await expect.poll(() => app.body("2026-01-07")).toBe("text");
      expect(errors).toEqual([]);
    });
  }
});

test.describe("a text of the server", () => {
  test("shows when the page comes back, and undo does not take it away", async ({ app, page }) => {
    await app.write("2026-02-01", "one\n");
    await visit(page, "/2026-02-01");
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

  test("waits for the end of a conversion", async ({ app, page }) => {
    await page.clock.install();
    await visit(page, "/2026-02-02");
    const saves = requestsTo(page, "saveText");
    const convert = await converter(page);
    await convert.show("か");
    await app.write("2026-02-02", "from the Mac");
    await comeBack(page);
    await page.clock.runFor(60_000);
    expect(await text(page)).toBe("か");
    await convert.show("");
    await expect.poll(() => text(page)).toBe("from the Mac");
    expect(await app.body("2026-02-02")).toBe("from the Mac");
    expect(saves.join()).not.toContain("か");
  });
});

test.describe("a conversion", () => {
  test("is saved only once it has ended", async ({ app, page }) => {
    await page.clock.install();
    await visit(page, "/2026-02-03");
    const saves = requestsTo(page, "saveText");
    const convert = await converter(page);
    await convert.show("にほん");
    await page.clock.runFor(60_000);
    await convert.accept("日本");
    await expect.poll(() => app.body("2026-02-03")).toBe("日本");
    expect(await text(page)).toBe("日本");
    expect(saves).toHaveLength(1);
  });

  test("is over when the focus leaves the editor, also if the browser does not say so", async ({
    app,
    page,
  }) => {
    await page.addInitScript(() => {
      const sentByPage = new WeakSet<Event>();
      const dispatch = EventTarget.prototype.dispatchEvent;
      EventTarget.prototype.dispatchEvent = function dispatchEvent(event) {
        sentByPage.add(event);
        return dispatch.call(this, event);
      };
      addEventListener(
        "compositionend",
        // Not by `isTrusted`: it is false for the event that Chrome sends when the focus moves.
        (event) => !sentByPage.has(event) && event.stopImmediatePropagation(),
        { capture: true },
      );
    });
    await visit(page, "/2026-02-04");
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

test.describe("the header", () => {
  test("goes away while the user types, until the mouse moves", async ({ page }) => {
    await visit(page, "/2026-03-01");
    const date = page.locator(".header-date");
    await page.keyboard.type("a");
    await expect(date).toHaveCSS("opacity", "0");
    await page.mouse.move(300, 300);
    await expect(date).toHaveCSS("opacity", "1");
  });

  test("comes back when the keyboard reaches it", async ({ page }) => {
    await visit(page, "/2026-03-01");
    const search = page.locator(".header-search");
    await page.keyboard.type("a");
    await expect(search).toHaveCSS("opacity", "0");
    await page.keyboard.press("Shift+Tab");
    await expect(search).toHaveCSS("opacity", "1");
  });

  test("goes on telling that text is not saved", async ({ page }) => {
    await page.clock.install();
    await visit(page, "/2026-03-01");
    await cutOff(page);
    await page.keyboard.type("a");
    await page.clock.runFor(35_000);
    await expect(notice(page)).toHaveText("Not saved. Retrying…");
    await expect(page.locator(".header-date")).toHaveCSS("opacity", "0");
    await expect(notice(page)).toHaveCSS("opacity", "1");
  });
});

test.describe("the editor", () => {
  test("keeps the cursor out from under the header", async ({ app, page }) => {
    await app.write("2026-03-01", Array.from({ length: 80 }, (_, line) => `${line}`).join("\n"));
    await visit(page, "/2026-03-01");
    for (let line = 0; line < 60; line++) {
      await page.keyboard.press("ArrowUp");
    }
    const header = await page.getByRole("banner").boundingBox();
    const top = await page.evaluate(
      () => getSelection()?.getRangeAt(0).getBoundingClientRect().top ?? 0,
    );
    expect(top).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0));
  });

  test("leaves the keys of code editors to the browser", async ({ page }) => {
    await visit(page, "/2026-03-02");
    await page.keyboard.type("zero\n  - one");
    for (const key of [
      "ControlOrMeta+BracketLeft",
      "ControlOrMeta+BracketRight",
      "ControlOrMeta+Slash",
      "ControlOrMeta+Shift+KeyK",
      "Alt+ArrowUp",
    ]) {
      await page.keyboard.press(key);
      expect(await text(page), key).toBe("zero\n  - one");
    }
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("two");
    expect(await text(page)).toBe("zero\n  - one\ntwo");
  });

  test("formats with Mod-S, which one undo takes back, and no save dialog opens", async ({
    app,
    page,
  }) => {
    await app.write("2026-03-03", "*  one\n# two");
    await visit(page, "/2026-03-03");
    await watchSaveKeys(page);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => text(page)).toBe("* one\n\n# two\n");
    await page.keyboard.press("ControlOrMeta+z");
    expect(await text(page)).toBe("*  one\n# two");
    await page.keyboard.press("ControlOrMeta+k");
    await expect(searchField(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+s");
    expect(await saveKeys(page)).toBe("kept kept ");
  });

  test("says for a while that it could not format, and leaves the text", async ({ app, page }) => {
    await app.write("2026-03-04", "*  one");
    await page.clock.install();
    await page.route("**/*.wasm", (route) => route.abort());
    await visit(page, "/2026-03-04");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(notice(page)).toHaveText("Couldn’t format.");
    expect(await text(page)).toBe("*  one");
    await page.clock.runFor(7000);
    await expect(notice(page)).toBeEmpty();
  });
});
