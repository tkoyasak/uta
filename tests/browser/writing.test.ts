import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { comeBack, cutOff, focused, startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

/** Stands in for a Japanese input method: `update` shows unconverted text, `commit` accepts. */
async function inputMethod(context: BrowserContext, page: Page) {
  const session = await context.newCDPSession(page);
  return {
    update: (reading: string) =>
      session.send("Input.imeSetComposition", {
        text: reading,
        selectionStart: reading.length,
        selectionEnd: reading.length,
      }),
    commit: (converted: string) => session.send("Input.insertText", { text: converted }),
  };
}

/** Saves `body` elsewhere and lets `page` hear of it, as when it comes back to the front. */
async function changeElsewhere(page: Page, date: string, body: string) {
  await app.write(date, body);
  await comeBack(page);
}

/** As `changeElsewhere`, but the answer to the refresh is still on its way until `arrive`. */
async function refreshOnTheWay(context: BrowserContext, page: Page, date: string, body: string) {
  const gate = Promise.withResolvers<void>();
  await context.route(`**/api/entries/${date}`, async (route) => {
    if (route.request().method() === "GET") {
      await gate.promise;
    }
    await route.continue();
  });
  const asked = page.waitForRequest((request) => request.url().endsWith(date));
  await changeElsewhere(page, date, body);
  await asked;
  return {
    async arrive() {
      const answered = page.waitForResponse((response) => response.url().endsWith(date));
      gate.resolve();
      await (await answered).finished();
      await page.waitForTimeout(100);
    },
  };
}

/** For each press of Mod-S, whether the browser was kept from its save dialog. */
async function saveKeys(page: Page) {
  await page.evaluate(() => {
    addEventListener("keydown", (event) => {
      if (event.key === "s") {
        document.body.dataset["kept"] =
          `${document.body.dataset["kept"] ?? ""}${event.defaultPrevented ? "y" : "n"}`;
      }
    });
  });
  return () => page.evaluate(() => document.body.dataset["kept"]);
}

describe("opening the app", () => {
  it("shows today at /, with the cursor in the editor", async () => {
    await app.write("today", "");
    const { date } = await app.read("today");
    const page = await visit(await app.device(), app);
    expect(await focused(page)).toContain("cm-content");
    await page.keyboard.type("first words");
    await expect.poll(() => app.body(date)).toBe("first words");
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await page.title()).toContain(`${Number(date.slice(8))}, ${date.slice(0, 4)}`);
  });
});

describe("typed text", () => {
  it("is saved by itself and there after a reload", async () => {
    await app.write("2026-01-10", "");
    const page = await visit(await app.device(), app, "/2026-01-10");
    await page.keyboard.type("kept　as typed \n  indented");
    await expect.poll(() => app.body("2026-01-10")).toBe("kept　as typed \n  indented");
    await page.reload();
    await expect.poll(() => text(page)).toBe("kept　as typed \n  indented");
  });

  it("is not lost when the tab is closed right after typing", async () => {
    await app.write("2026-01-11", "");
    const page = await visit(await app.device(), app, "/2026-01-11");
    await page.keyboard.type("gone in a hurry");
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => app.body("2026-01-11")).toBe("gone in a hurry");
  });

  it("comes back from the device when the last save never arrived", async () => {
    await app.write("2026-01-12", "");
    const context = await app.device();
    const first = await visit(context, app, "/2026-01-12");
    await cutOff(first);
    await first.keyboard.type("only on the device");
    await first.close();
    expect(await app.body("2026-01-12")).toBe("");
    const page = await visit(context, app, "/2026-01-12");
    expect(await text(page)).toBe("only on the device");
    await expect.poll(() => app.body("2026-01-12")).toBe("only on the device");
  });
});

describe("a long entry", () => {
  it("keeps the cursor out from under the header", async () => {
    await app.write("2026-01-19", Array.from({ length: 80 }, (_, i) => `line ${i}`).join("\n"));
    const page = await visit(
      await app.device({ viewport: { width: 390, height: 500 } }),
      app,
      "/2026-01-19",
    );
    /** How far the cursor's line starts below the header. */
    const room = () =>
      page.evaluate(() => {
        const line = document.getSelection()!.anchorNode!.parentElement!.closest(".cm-line")!;
        const header = document.querySelector("header")!;
        return line.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
      });
    for (let step = 0; step < 30; step++) {
      await page.keyboard.press("ArrowUp");
    }
    await expect.poll(room).toBeGreaterThanOrEqual(0);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(room).toBeLessThan(0);
    await page.keyboard.type("x");
    await expect.poll(room).toBeGreaterThanOrEqual(0);
  });
});

describe("text from the server", () => {
  it("is never taken back by undo", async () => {
    await app.write("2026-01-13", "");
    const page = await visit(await app.device(), app, "/2026-01-13");
    await page.keyboard.type("mine");
    await expect.poll(() => app.body("2026-01-13")).toBe("mine");
    await changeElsewhere(page, "2026-01-13", "mine\nfrom elsewhere");
    await expect.poll(() => text(page)).toBe("mine\nfrom elsewhere");
    for (let step = 0; step < 4; step++) {
      await page.keyboard.press("ControlOrMeta+z");
    }
    expect(await text(page)).toBe("\nfrom elsewhere");
  });

  it("waits while Japanese is being converted", async () => {
    await app.write("2026-01-14", "前\n");
    const context = await app.device();
    const page = await visit(context, app, "/2026-01-14");
    const japanese = await inputMethod(context, page);
    const refresh = await refreshOnTheWay(context, page, "2026-01-14", "elsewhere\n");
    await japanese.update("にほん");
    await refresh.arrive();
    expect(await text(page)).toBe("前\nにほん");
    await japanese.update("");
    await expect.poll(() => text(page)).toBe("前\n");
    await comeBack(page);
    await expect.poll(() => text(page)).toBe("elsewhere\n");
  });

  it("neither breaks nor doubles the text being converted", async () => {
    await app.write("2026-01-15", "前\n");
    const context = await app.device();
    const page = await visit(context, app, "/2026-01-15");
    const japanese = await inputMethod(context, page);
    const refresh = await refreshOnTheWay(context, page, "2026-01-15", "elsewhere\n");
    await japanese.update("にほん");
    await refresh.arrive();
    await japanese.update("日本");
    await japanese.commit("日本");
    await page.getByRole("alert").waitFor();
    expect(await text(page)).toBe("前\n日本");
    expect(await page.locator(".conflict-text").textContent()).toBe("elsewhere\n");
  });
});

describe("a conversion that the focus leaves", () => {
  it("is over and saved, even if the browser does not say so", async () => {
    await app.write("2026-01-16", "");
    const context = await app.device();
    // Chrome sends `compositionend` before `blur`. WebKit sends none if the page moves the focus.
    await context.addInitScript(() => {
      const left = new AbortController();
      addEventListener("compositionend", (event) => event.stopImmediatePropagation(), {
        capture: true,
        signal: left.signal,
      });
      addEventListener("blur", () => left.abort(), true);
    });
    const page = await visit(context, app, "/2026-01-16");
    await (await inputMethod(context, page)).update("にほん");
    await page.locator(".bar-search").click();
    await expect.poll(() => focused(page)).toContain("palette-input");
    await expect.poll(() => app.body("2026-01-16")).toBe("にほん");
  });

  it("goes on if only the window has lost the focus", async () => {
    await app.write("2026-01-17", "");
    const context = await app.device();
    await context.clock.install();
    const page = await visit(context, app, "/2026-01-17");
    const japanese = await inputMethod(context, page);
    await japanese.update("にほん");
    await page.locator(".cm-content").dispatchEvent("blur");
    await page.clock.runFor(5000);
    expect(await app.body("2026-01-17")).toBe("");
    await japanese.commit("日本");
    await expect.poll(() => app.body("2026-01-17")).toBe("日本");
  });
});

describe("keys that code editors use", () => {
  it("leave the text as it is, and stay with the browser", async () => {
    await app.write("2026-01-18", "　one\n- two\nthree");
    const page = await visit(await app.device(), app, "/2026-01-18");
    await page.keyboard.press("ArrowUp");
    // Kept on the page, where a later read finds what the listener saw.
    await page.evaluate(() => {
      addEventListener("keydown", (event) => {
        if (event.defaultPrevented) {
          document.body.dataset["taken"] = event.code;
        }
      });
    });
    for (const keys of [
      "ControlOrMeta+BracketLeft",
      "ControlOrMeta+BracketRight",
      "ControlOrMeta+Slash",
      "ControlOrMeta+KeyI",
      "ControlOrMeta+KeyU",
      "ControlOrMeta+Shift+KeyK",
      "ControlOrMeta+Alt+Backslash",
      "ControlOrMeta+Enter",
      "Alt+KeyL",
      "Alt+ArrowUp",
      "Alt+Shift+ArrowDown",
    ]) {
      await page.keyboard.press(keys);
      expect(await text(page), keys).toBe("　one\n- two\nthree");
    }
    expect(await page.evaluate(() => document.body.dataset["taken"])).toBeUndefined();
  });
});

describe("Mod-S", () => {
  it("formats, and one undo takes that back", async () => {
    await app.write("2026-01-16", "*  one\n\n\n*  two");
    const page = await visit(await app.device(), app, "/2026-01-16");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => text(page)).toBe("* one\n\n* two\n");
    await expect.poll(() => app.body("2026-01-16")).toBe("* one\n\n* two\n");
    await page.keyboard.press("ControlOrMeta+z");
    expect(await text(page)).toBe("*  one\n\n\n*  two");
  });

  it("never opens the browser's save dialog, over the palette and when held down too", async () => {
    const page = await visit(await app.device(), app);
    await page.locator(".calendar-trigger").waitFor();
    const kept = await saveKeys(page);
    await page.keyboard.press("ControlOrMeta+k");
    await page.locator(".palette-input").waitFor();
    await page.keyboard.down("ControlOrMeta");
    await page.keyboard.down("s");
    await page.keyboard.down("s");
    await page.keyboard.up("s");
    await page.keyboard.up("ControlOrMeta");
    expect(await kept()).toBe("yy");
  });

  it("never opens the browser's save dialog while the entry is loading", async () => {
    const context = await app.device();
    await context.route("**/api/entries/*", () => {});
    const page = await context.newPage();
    await page.goto(app.url);
    await page.locator(".bar").waitFor();
    const kept = await saveKeys(page);
    await page.keyboard.press("ControlOrMeta+s");
    expect(await kept()).toBe("y");
  });
});
