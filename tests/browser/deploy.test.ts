import type { BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { notice, startApp, text, visit } from "./app";
import type { App } from "./app";

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => app.closeDevices());
afterAll(() => app.stop());

/** How often the page itself has been asked for, which a reload adds to. */
function countLoads(page: Page) {
  const loads = { count: 0 };
  page.on("request", (request) => {
    if (request.isNavigationRequest()) {
      loads.count++;
    }
  });
  return loads;
}

/** What Cloudflare answers for a part that a new version no longer has: the page itself. */
async function deletePart(context: BrowserContext, pattern: string, deleted: () => boolean) {
  await context.route(pattern, (route) =>
    deleted()
      ? route.fulfill({ contentType: "text/html", body: "<!doctype html>" })
      : route.continue(),
  );
}

/** Lets the page find another version on the server while `deployed`. A reload still gets this one. */
async function deploy(context: BrowserContext, deployed: () => boolean) {
  await context.route(`${app.url}/`, (route) =>
    deployed() && !route.request().isNavigationRequest()
      ? route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><script type="module" src="/assets/index-new.js"></script>',
        })
      : route.fallback(),
  );
}

/** Lets the page's clock run until `settled`, a second at a time, so that its requests can finish. */
async function runFor(page: Page, seconds: number) {
  for (let second = 0; second < seconds; second++) {
    await page.clock.runFor(1000).catch(() => {});
  }
}

describe("a part that is missing after a deploy", () => {
  it("reloads the page once, and not again when that did not help", async () => {
    const context = await app.device();
    await context.clock.install();
    await deletePart(context, "**/assets/CalendarPopup-*.js", () => true);
    await deploy(context, () => true);
    const page = await context.newPage();
    const loads = countLoads(page);
    await page.goto(app.url);
    await page.locator(".cm-content").waitFor();
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(2);
    await page.locator(".cm-content").waitFor();
    await runFor(page, 20);
    expect(loads.count).toBe(2);
  });

  it("waits for a pause in typing and keeps what was typed", async () => {
    await app.write("2026-06-01", "before\n");
    const context = await app.device();
    await context.clock.install();
    let deleted = false;
    await deletePart(context, "**/assets/bmd-*.js", () => deleted);
    await deploy(context, () => deleted);
    const page = await context.newPage();
    const loads = countLoads(page);
    await page.goto(`${app.url}/2026-06-01`);
    await page.locator(".calendar-trigger").waitFor();
    await runFor(page, 15);

    deleted = true;
    await page.keyboard.press("ControlOrMeta+s");
    for (let word = 0; word < 6; word++) {
      await page.keyboard.type("word ");
      await runFor(page, 1);
    }
    expect(loads.count).toBe(1);
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(2);
    await page.locator(".cm-content").waitFor();
    await expect.poll(() => text(page)).toBe(`before\n${"word ".repeat(6)}`);
    await expect.poll(() => app.body("2026-06-01")).toBe(`before\n${"word ".repeat(6)}`);
  });

  it("does not reload while the server cannot be reached", async () => {
    const context = await app.device();
    await context.clock.install();
    let offline = false;
    await deploy(context, () => true);
    await context.route(app.url + "/", (route) => (offline ? route.abort() : route.fallback()));
    await deletePart(context, "**/assets/bmd-*.js", () => offline);
    const page = await visit(context, app);
    const loads = countLoads(page);
    await page.locator(".calendar-trigger").waitFor();
    offline = true;
    await page.keyboard.press("ControlOrMeta+s");
    await runFor(page, 20);
    expect(loads.count).toBe(0);
    offline = false;
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
  });
});

describe("a part that is missing because the connection is gone", () => {
  it("loads once the connection is back, without a reload", async () => {
    await app.write("2026-06-02", "*  one");
    const context = await app.device();
    await context.clock.install();
    let offline = false;
    await context.route("**/*", (route) => (offline ? route.abort() : route.fallback()));
    const page = await visit(context, app, "/2026-06-02");
    await page.locator(".calendar-trigger").waitFor();
    const loads = countLoads(page);
    offline = true;
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => notice(page).textContent()).toBe("Couldn’t format.");
    await runFor(page, 5);
    offline = false;
    await runFor(page, 5);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => text(page)).toBe("* one\n");
    await runFor(page, 10);
    expect(loads.count).toBe(0);
  });

  it("does not hide a later deploy", async () => {
    const context = await app.device();
    await context.clock.install();
    let offline = false;
    let deployed = false;
    await deploy(context, () => deployed);
    await context.route("**/api/**", (route) =>
      deployed ? route.fulfill({ status: 400 }) : route.fallback(),
    );
    await context.route("**/*", (route) => (offline ? route.abort() : route.fallback()));
    const page = await visit(context, app);
    await page.locator(".calendar-trigger").waitFor();
    const loads = countLoads(page);
    offline = true;
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => notice(page).textContent()).toBe("Couldn’t format.");
    await runFor(page, 5);
    offline = false;
    await runFor(page, 15);
    expect(loads.count).toBe(0);
    deployed = true;
    await page.keyboard.type("typed");
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
  });
});

describe("a part that the browser does not ask for again once it failed", () => {
  it("comes with one reload, as soon as the server can be reached", async () => {
    await app.write("2026-06-04", "before");
    const context = await app.device();
    await context.clock.install();
    let loads = { count: 0 };
    // As in Safari before the fix of WebKit bug 319492: only a new page gets the file.
    await context.route("**/assets/CalendarPopup-*.js", (route) =>
      loads.count === 0 ? route.abort() : route.fallback(),
    );
    const page = await visit(context, app, "/2026-06-04");
    loads = countLoads(page);
    await page.keyboard.type(" typed");
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
    await page.locator(".calendar-trigger").waitFor();
    expect(await text(page)).toBe("before typed");
    await runFor(page, 20);
    expect(loads.count).toBe(1);
  });

  it("does not reload while the user reads the matches of a search", async () => {
    await app.write("2026-06-05", "needle");
    const context = await app.device();
    await context.clock.install();
    await context.route("**/assets/CalendarPopup-*.js", (route) => route.abort());
    const page = await visit(context, app, "/2026-06-05");
    const loads = countLoads(page);
    await page.locator(".bar-search").click();
    await page.locator(".palette-input").fill("needle");
    await runFor(page, 30);
    expect(loads.count).toBe(0);
    expect(await page.locator(".palette-match").count()).toBe(1);
    // The first one clears the field.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
  });

  it("brings back formatting too, without another press", async () => {
    await app.write("2026-06-06", "*  one");
    const context = await app.device();
    await context.clock.install();
    let loads = { count: 0 };
    await context.route("**/assets/bmd-*.js", (route) =>
      loads.count === 0 ? route.abort() : route.fallback(),
    );
    const page = await visit(context, app, "/2026-06-06");
    loads = countLoads(page);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => notice(page).textContent()).toBe("Couldn’t format.");
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
    await page.locator(".calendar-trigger").waitFor();
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => text(page)).toBe("* one\n");
  });
});

describe("a session of Cloudflare Access that ends while the page is open", () => {
  it("reloads the page, which then logs in, and does so again a month later", async () => {
    await app.write("2026-06-03", "before");
    const context = await app.device();
    await context.clock.install();
    let ended = false;
    await context.route(`${app.url}/**`, (route) => {
      if (route.request().isNavigationRequest()) {
        // As the login page does by itself while the identity provider still knows the user.
        ended = false;
      }
      return ended
        ? route.fulfill({ status: 302, headers: { location: "https://login.example/" } })
        : route.fallback();
    });
    const page = await visit(context, app, "/2026-06-03");
    const loads = countLoads(page);
    async function typeAfterTheEnd(typed: string) {
      await page.locator(".calendar-trigger").waitFor();
      const before = loads.count;
      ended = true;
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.type(typed);
      await expect
        .poll(async () => {
          await runFor(page, 1);
          return loads.count;
        })
        .toBe(before + 1);
    }

    await typeAfterTheEnd(" first");
    await expect.poll(() => app.body("2026-06-03")).toBe("before first");
    await expect.poll(() => text(page)).toBe("before first");

    await page.clock.fastForward(30 * 24 * 60 * 60 * 1000);
    await typeAfterTheEnd(" second");
    await expect.poll(() => app.body("2026-06-03")).toBe("before first second");
    await expect.poll(() => text(page)).toBe("before first second");
  });
});

describe("a request that the API no longer accepts", () => {
  it("reloads the page once", async () => {
    const context = await app.device();
    await context.clock.install();
    await context.route("**/api/dates?*", (route) => route.fulfill({ status: 404, body: "" }));
    await deploy(context, () => true);
    const page = await visit(context, app);
    const loads = countLoads(page);
    await page.locator(".calendar-trigger").click();
    await expect
      .poll(async () => {
        await runFor(page, 1);
        return loads.count;
      })
      .toBe(1);
    await page.locator(".calendar-trigger").click();
    await runFor(page, 20);
    expect(loads.count).toBe(1);
  });
});
