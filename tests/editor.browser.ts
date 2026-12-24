import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { PREFIX } from "../src/entities/entries/device";
import { todayIn } from "../src/libraries/date";
import { editor, inputMethod, launch, openDevice, pause, ready, textOf } from "./support/browser";
import { bodyOnServer, saveOnServer, startWorker } from "./support/worker";

let browser: Browser;
let worker: Awaited<ReturnType<typeof startWorker>>;
beforeAll(async () => {
  [browser, worker] = await Promise.all([launch(), startWorker()]);
}, 60_000);
afterAll(async () => {
  await Promise.all([browser.close(), worker.stop()]);
});

let days = 0;
/** A device, and a date that no other test uses. */
async function setUp() {
  const date = new Date(Date.UTC(2020, 0, (days += 1))).toISOString().slice(0, 10);
  const device = await openDevice(await browser.newContext());
  return { date, device, open: () => device.open(`/${date}`) };
}

vi.setConfig({ testTimeout: 40_000 });

/** Not expect.poll: it belongs to one test, and these tests run at once. */
const eventually = <Value>(read: () => Promise<Value> | Value, expected: Value) =>
  vi.waitFor(async () => expect(await read()).toEqual(expected), {
    timeout: 15_000,
    interval: 100,
  });
const saved = (date: string, body: string) => eventually(() => bodyOnServer(date), body);
const shows = (page: Page, text: string) => eventually(() => textOf(page), text);
/** Coming to the front makes a page fetch what other devices sent. */
const front = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

async function press(page: Page, key: string, times: number) {
  for (let count = 0; count < times; count += 1) {
    await page.keyboard.press(key);
  }
}

/** Headless Chromium keeps every tab visible, so the test says otherwise. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (value ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

describe.concurrent("the entry page", () => {
  it("opens today, ready to type", async () => {
    const { device } = await setUp();
    const page = await device.open("/");
    expect(new URL(page.url()).pathname).toBe(`/${todayIn()}`);
    await page.keyboard.type("typed without a click");
    await eventually(async () => (await textOf(page)).includes("typed without a click"), true);
    expect(device.errors).toEqual([]);
  });

  it("opens today instead of a later date", async () => {
    const { device } = await setUp();
    const page = await device.open("/9999-01-01");
    await eventually(() => new URL(page.url()).pathname, `/${todayIn()}`);
  });

  it("saves by itself and brings in edits from another device", async () => {
    const { date, device, open } = await setUp();
    const mac = await open();
    await mac.keyboard.type("lunch");
    await saved(date, "lunch");
    await eventually(() => device.stored(mac), 0);
    const phone = await (await openDevice(await browser.newContext())).open(`/${date}`);
    await shows(phone, "lunch");
    await phone.keyboard.type(" at noon");
    await saved(date, "lunch at noon");
    await front(mac);
    await shows(mac, "lunch at noon");
    await mac.keyboard.type("!");
    await saved(date, "lunch! at noon");
  });

  it("saves when the user leaves at once", async () => {
    const { date, open } = await setUp();
    const page = await open();
    await page.keyboard.type("quick");
    await page.goto("about:blank");
    await saved(date, "quick");
  });

  it("formats with Mod-s, and undo takes it back", async () => {
    const { date, open } = await setUp();
    const page = await open();
    await page.keyboard.type("* one\n* two");
    const before = await textOf(page);
    await page.keyboard.press("ControlOrMeta+s");
    await eventually(async () => (await textOf(page)) !== before, true);
    await saved(date, await textOf(page));
    await page.keyboard.press("ControlOrMeta+z");
    await shows(page, before);
    await saved(date, before);
  });
});

describe.concurrent("Japanese conversion", () => {
  it("is not disturbed by text from another device", async () => {
    const { date, device, open } = await setUp();
    const mac = await open();
    await mac.keyboard.type("base ");
    await saved(date, "base ");
    const ime = await inputMethod(mac);
    await ime.convert("き");
    const other = await open();
    await other.keyboard.press("ControlOrMeta+ArrowUp");
    await other.keyboard.press("ControlOrMeta+Home");
    await other.keyboard.type("OTHER ");
    await saved(date, "OTHER base ");
    await front(mac);
    await pause(500);
    await ime.convert("きょう");
    expect(await textOf(mac)).toBe("base きょう");
    await ime.commit("今日");
    await shows(mac, "OTHER base 今日");
    await mac.keyboard.type("!");
    await saved(date, "OTHER base 今日!");
    await press(mac, "ControlOrMeta+z", 9);
    await shows(mac, "OTHER ");
    expect(device.errors).toEqual([]);
  });

  it("is not saved half-way", async () => {
    const { date, open } = await setUp();
    const page = await open();
    const ime = await inputMethod(page);
    await ime.convert("きょう");
    await pause(2500);
    expect(await bodyOnServer(date)).toBe("");
    await ime.commit("今日");
    await saved(date, "今日");
  });

  it.each([
    ["rare kanji", "𠮷", "𠮟"],
    ["emoji", "😀", "😁"],
  ])("changes one of two %s that share half of their code", async (_, before, after) => {
    const { date, open } = await setUp();
    const page = await open();
    const ime = await inputMethod(page);
    await ime.commit(`a${before}b`);
    await saved(date, `a${before}b`);
    await press(page, "ArrowLeft", 1);
    await page.keyboard.press("Shift+ArrowLeft");
    await ime.convert(after);
    await ime.commit(after);
    await saved(date, `a${after}b`);
    await shows(page, `a${after}b`);
  });
});

describe.concurrent("without a connection", () => {
  it("adds the text to the end once the body arrives, and undo leaves the body alone", async () => {
    const { date, device, open } = await setUp();
    const first = await open();
    await first.keyboard.type("morning");
    await saved(date, "morning");
    await eventually(() => device.stored(first), 0);
    await first.close();
    device.connect(false);
    const page = await open();
    expect(await page.getByRole("status").textContent()).toContain("added to its end");
    await page.keyboard.type("evening");
    await press(page, "ArrowLeft", 3);
    device.connect(true);
    await shows(page, "morning\n\nevening");
    expect(await page.getByRole("status").count()).toBe(0);
    await page.keyboard.type("|");
    await saved(date, "morning\n\neven|ing");
    await press(page, "ControlOrMeta+z", 4);
    await shows(page, "morning\n\n");
    expect(await device.stored(page)).toBeLessThanOrEqual(1);
  });

  it("waits with the arriving body until a conversion ends", async () => {
    const { date, device, open } = await setUp();
    const first = await open();
    await first.keyboard.type("morning");
    await saved(date, "morning");
    await eventually(() => device.stored(first), 0);
    await first.close();
    device.connect(false);
    const page = await open();
    const ime = await inputMethod(page);
    await ime.convert("き");
    device.connect(true);
    await front(page);
    await pause(1000);
    expect(await textOf(page)).toBe("き");
    await ime.convert("気");
    await ime.commit("気");
    await saved(date, "morning\n\n気");
  });

  it("brings the text back after the tab was closed", async () => {
    const { date, device, open } = await setUp();
    const first = await open();
    await first.keyboard.type("saved.");
    await saved(date, "saved.");
    device.connect(false);
    await first.keyboard.type(" unsent.");
    await first.close();
    const page = await open();
    expect(await textOf(page)).toBe("saved. unsent.");
    await page.keyboard.type(" more.");
    device.connect(true);
    await saved(date, "saved. unsent. more.");
    await eventually(() => device.stored(page), 0);
  });

  it("keeps the text of two tabs apart, and adds both", async () => {
    const { date, device, open } = await setUp();
    device.connect(false);
    const tabs = [await open(), await open()];
    await tabs[0].keyboard.type("from A");
    await tabs[1].keyboard.type("from B");
    for (const tab of tabs) {
      await tab.close();
    }
    device.connect(true);
    const page = await open();
    await eventually(
      async () => (await bodyOnServer(date)).split("\n\n").toSorted(),
      ["from A", "from B"],
    );
    await eventually(() => device.stored(page), 0);
  });

  it("lets a new tab show and send the text of a hidden tab, once", async () => {
    const { date, device, open } = await setUp();
    device.connect(false);
    const hidden = await open();
    await hidden.keyboard.type("only once");
    await setHidden(hidden, true);
    const page = await open();
    expect(await textOf(page)).toBe("only once");
    device.connect(true);
    await saved(date, "only once");
    await setHidden(hidden, false);
    await shows(hidden, "only once");
    await front(page);
    await pause(1500);
    expect(await bodyOnServer(date)).toBe("only once");
  });

  it("goes on in a tab that was hidden for a while", async () => {
    const { date, device, open } = await setUp();
    device.connect(false);
    const page = await open();
    await page.keyboard.type("before");
    await setHidden(page, true);
    await setHidden(page, false);
    await eventually(() => editor(page).getAttribute("aria-readonly"), null);
    await page.keyboard.type(" after");
    device.connect(true);
    await saved(date, "before after");
  });
});

describe.concurrent("a page that is hidden or waits while it opens", () => {
  it("lets the user type 3 seconds after opening the app when the server hangs", async () => {
    const { device } = await setUp();
    const answer = device.hang();
    const page = await device.visit("/");
    const start = Date.now();
    await ready(page);
    // Far above 3 seconds, because the other tests run at the same time.
    expect(Date.now() - start).toBeLessThan(10_000);
    await page.keyboard.type("typed while waiting");
    answer();
    // Another test writes to today as well.
    await eventually(async () => (await bodyOnServer(todayIn())).includes("typed while"), true);
  });

  it("does not wait for the server when the device knows that it is offline", async () => {
    const { device } = await setUp();
    const page = await device.open("/2018-04-14");
    device.hang();
    await page.context().setOffline(true);
    await page.getByRole("button", { name: "Calendar" }).click();
    const start = Date.now();
    await page.locator(".calendar-day", { hasText: /^15$/ }).click();
    await page.locator(".entry-heading", { hasText: "2018-04-15" }).waitFor();
    await ready(page);
    expect(Date.now() - start).toBeLessThan(2500);
  });

  it("stays locked when it is hidden and shown again before the body arrives", async () => {
    const { date, device, open } = await setUp();
    const first = await open();
    await first.keyboard.type("morning");
    await saved(date, "morning");
    await eventually(() => device.stored(first), 0);
    const answer = device.hang();
    const page = await device.visit(`/${date}`);
    await editor(page).waitFor();
    await setHidden(page, true);
    await setHidden(page, false);
    await pause(500);
    expect(await editor(page).getAttribute("aria-readonly")).toBe("true");
    answer();
    await shows(page, "morning");
  });

  it("loads and saves a date that was opened while the page was hidden", async () => {
    const { device } = await setUp();
    const answer = device.hang();
    const page = await device.visit("/9999-12-30");
    await editor(page).waitFor();
    await setHidden(page, true);
    await page.evaluate(() => {
      history.pushState({}, "", "/2019-05-05");
    });
    answer();
    await page.locator(".entry-heading", { hasText: "2019-05-05" }).waitFor();
    await setHidden(page, false);
    await ready(page);
    await page.keyboard.type("back again");
    await saved("2019-05-05", "back again");
  });

  it("does not take a date for too late because the server refused another one", async () => {
    const { date, device, open } = await setUp();
    device.connect(false);
    const seed = await open();
    await seed.evaluate((prefix) => {
      localStorage.setItem(
        `${prefix}ahead`,
        JSON.stringify({
          version: 1,
          date: "9999-12-31",
          contents: { kind: "addition", text: "from a fast clock" },
        }),
      );
    }, PREFIX);
    await seed.close();
    device.connect(true);
    device.breakDate(date);
    const page = await open();
    await pause(500);
    expect(new URL(page.url()).pathname).toBe(`/${date}`);
    await page.keyboard.type("still here");
    device.breakDate("");
    await saved(date, "still here");
  });
});

it("says that the text is not kept when the storage fails, and still sends it", async () => {
  const { date, device, open } = await setUp();
  const page = await open();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  device.connect(false);
  await page.keyboard.type("still here");
  await page.getByText("cannot keep your text").waitFor();
  device.connect(true);
  await saved(date, "still here");
  await eventually(() => page.getByRole("alert").count(), 0);
});

const palette = (page: Page) => page.getByRole("combobox", { name: "Search" });
const entryRows = (page: Page) => page.getByRole("option", { name: /^\d{4}-\d{2}-\d{2}/ });
/** One page of search results holds 50 of these 60 entries. */
const saveTwoPages = (year: number, body: string) =>
  Promise.all(
    Array.from({ length: 60 }, (_, day) =>
      saveOnServer(new Date(Date.UTC(year, 0, day + 1)).toISOString().slice(0, 10), body),
    ),
  );
const pathOf = (page: Page) => new URL(page.url()).pathname;

describe.concurrent("the calendar", () => {
  it("marks the days with an entry and opens the one that is picked", async () => {
    const { device } = await setUp();
    await Promise.all(["2018-02-01", "2018-02-28"].map((date) => saveOnServer(date, "entry")));
    const page = await device.open("/2018-02-14");
    await page.getByRole("button", { name: "Calendar" }).click();
    await eventually(
      () =>
        page
          .locator(".calendar-day-marked")
          .evaluateAll((days) => days.map((day) => day.textContent)),
      ["1", "28"],
    );
    await page.locator(".calendar-day", { hasText: /^28$/ }).click();
    await eventually(() => pathOf(page), "/2018-02-28");
    await shows(page, "entry");
    await page.keyboard.type("typed after picking: ");
    await saved("2018-02-28", "entrytyped after picking: ");
  });

  it("does not offer a day after today", async () => {
    const { device } = await setUp();
    const page = await device.open("/");
    await page.getByRole("button", { name: "Calendar" }).click();
    const next = page.getByRole("button", { name: "Next month" });
    await next.waitFor();
    expect(await next.isDisabled()).toBe(true);
  });

  it("opens any day without a connection", async () => {
    const { device } = await setUp();
    const page = await device.open("/2018-03-14");
    device.connect(false);
    await page.getByRole("button", { name: "Calendar" }).click();
    await page.locator(".calendar-day", { hasText: /^15$/ }).click();
    await eventually(() => pathOf(page), "/2018-03-15");
    await ready(page);
  });
});

describe.concurrent("the search", () => {
  it("finds an entry and opens it, from the keyboard alone", async () => {
    const { device } = await setUp();
    await saveOnServer("2017-01-01", "The Kingfisher by the river");
    const page = await device.open("/2017-05-05");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("kingfisher");
    await page.getByRole("option", { name: /2017-01-01 Sun/ }).waitFor();
    await page.keyboard.press("Enter");
    await eventually(() => pathOf(page), "/2017-01-01");
    await shows(page, "The Kingfisher by the river");
    await page.keyboard.type("!");
    await saved("2017-01-01", "The Kingfisher by the river!");
  });

  it("reaches the oldest of many matches with the arrow keys", async () => {
    const { device } = await setUp();
    await saveTwoPages(2016, "a rare heron");
    const page = await device.open("/2017-05-06");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("rare heron");
    await page.getByRole("option", { name: /2016-02-29/ }).waitFor();
    await press(page, "ArrowDown", 49);
    await page.getByRole("option", { name: /2016-01-01/ }).waitFor();
    await press(page, "ArrowDown", 10);
    await page.keyboard.press("Enter");
    await eventually(() => pathOf(page), "/2016-01-01");
  });

  it("reaches the oldest match again after another search in between", async () => {
    const { device } = await setUp();
    await saveTwoPages(2015, "a grey plover");
    const page = await device.open("/2017-05-08");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("grey plover");
    await eventually(() => entryRows(page).count(), 50);
    await press(page, "ArrowDown", 49);
    await eventually(() => entryRows(page).count(), 60);
    await page.keyboard.type("x");
    await eventually(() => entryRows(page).count(), 0);
    await page.keyboard.press("Backspace");
    await eventually(() => entryRows(page).count(), 50);
    await press(page, "ArrowDown", 49);
    await eventually(() => entryRows(page).count(), 60);
  });

  it("loads more matches when the list is scrolled to its end", async () => {
    const { device } = await setUp();
    await saveTwoPages(2014, "a tawny owl");
    const page = await device.open("/2017-05-09");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("tawny owl");
    await eventually(() => entryRows(page).count(), 50);
    await page.getByRole("listbox").evaluate((list) => list.scrollTo(0, list.scrollHeight));
    await eventually(() => entryRows(page).count(), 60);
  });

  it("keeps the matches on screen when loading more fails, and tries again", async () => {
    const { device } = await setUp();
    await saveTwoPages(2013, "a common snipe");
    const page = await device.open("/2017-05-10");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("common snipe");
    await eventually(() => entryRows(page).count(), 50);
    device.connect(false);
    await press(page, "ArrowDown", 49);
    await page.getByText("Search failed").waitFor();
    expect(await entryRows(page).count()).toBe(50);
    device.connect(true);
    await press(page, "ArrowUp", 1);
    await press(page, "ArrowDown", 1);
    await eventually(() => entryRows(page).count(), 60);
    device.connect(false);
    await page.keyboard.type("s");
    await page.getByText("Search failed").waitFor();
    expect(await entryRows(page).count()).toBe(0);
  });

  it("waits until a Japanese conversion ends", async () => {
    const { device } = await setUp();
    await saveOnServer("2017-01-02", "夜に映画を見た");
    const page = await device.open("/2017-05-11");
    const searched: Array<unknown> = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/search")) {
        searched.push(request.postDataJSON());
      }
    });
    await page.keyboard.press("ControlOrMeta+k");
    await palette(page).waitFor();
    const ime = await inputMethod(page);
    for (const text of ["え", "えいg", "えいが"]) {
      await ime.convert(text);
      await pause(500);
      expect(await page.getByText("No results").isVisible()).toBe(false);
    }
    expect(searched).toEqual([]);
    await ime.commit("映画");
    await page.getByRole("option", { name: /2017-01-02/ }).waitFor();
    expect(searched).toEqual([{ text: "映画" }]);
  });

  it("goes to a typed date without a connection, and says that it cannot search", async () => {
    const { device } = await setUp();
    const page = await device.open("/2017-05-07");
    device.connect(false);
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("2017/6/8");
    await page.getByText("Search failed").waitFor();
    await page.keyboard.press("Enter");
    await eventually(() => pathOf(page), "/2017-06-08");
  });

  it("formats the entry", async () => {
    const { date, open } = await setUp();
    const page = await open();
    await page.keyboard.type("* one\n* two");
    const before = await textOf(page);
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("tidy");
    await page.keyboard.press("Enter");
    await eventually(async () => (await textOf(page)) !== before, true);
    await saved(date, await textOf(page));
  });

  it("gives the cursor back to the text when it closes", async () => {
    const { date, open } = await setUp();
    const page = await open();
    await page.keyboard.type("before");
    await page.keyboard.press("ControlOrMeta+k");
    await palette(page).waitFor();
    await page.keyboard.press("Escape");
    await palette(page).waitFor({ state: "hidden" });
    await page.keyboard.type(" and after");
    await saved(date, "before and after");
  });
});
