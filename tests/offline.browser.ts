import { readFile } from "node:fs/promises";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { PREFIX } from "../src/entities/entries/device";
import { todayIn } from "../src/libraries/date";
import { launch, ready, textOf } from "./support/browser";
import { builtFiles, cut, hang, anotherVersion, startHost } from "./support/host";
import type { Files } from "./support/host";

let browser: Browser;
let files: Files;
let assets: Array<string>;
beforeAll(async () => {
  [browser, files] = await Promise.all([launch(), builtFiles()]);
  assets = [...files.keys()].filter((name) => name.startsWith("/assets/"));
});
afterAll(async () => {
  await browser.close();
  await Promise.all(hosts.map((host) => host.stop()));
});

/** Not onTestFinished: tests that run at once would end each other's hosts. */
const hosts: Array<Awaited<ReturnType<typeof startHost>>> = [];
async function hostOf(served: Files) {
  const host = await startHost(served);
  hosts.push(host);
  return host;
}

vi.setConfig({ testTimeout: 40_000 });

const eventually = <Value>(read: () => Promise<Value> | Value, expected: Value) =>
  vi.waitFor(async () => expect(await read()).toEqual(expected), {
    timeout: 15_000,
    interval: 100,
  });

/** Waits until the installed version is the one that the host serves now. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const isSettled = async () => {
      await registration.update();
      const { installing, waiting, active } = registration;
      return installing === null && waiting === null && active?.state === "activated";
    };
    // Not `statechange`: an install that a newer version replaces never gets there.
    while (!(await isSettled())) {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    }
  });

const versionOf = (page: Page) =>
  page.evaluate(() => Number(document.documentElement.dataset["version"] ?? 1));

/** The paths that the service worker keeps. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const lists = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return lists
      .flat()
      .map((request) => new URL(request.url).pathname)
      .toSorted();
  });

/** What a tab gets for the files of the first version. The page itself means that one is missing. */
const typesFor = (page: Page) =>
  page.evaluate(
    (paths) =>
      Promise.all(paths.map(async (path) => (await fetch(path)).headers.get("content-type"))),
    assets,
  );

/** A device that has opened the app once with a connection. */
async function setUp() {
  const host = await hostOf(files);
  const context = await browser.newContext();
  const visit = async (path: string) => {
    const page = await context.newPage();
    await page.goto(host.origin + path);
    return page;
  };
  const first = await visit("/2020-01-01");
  await settled(first);
  return { host, visit, first };
}

describe.concurrent("the app without a connection", () => {
  it("opens any date, and keeps what is typed there", async () => {
    const { host, visit } = await setUp();
    host.fail(cut);
    const page = await visit("/2020-02-02");
    await ready(page);
    await page.keyboard.type("on the train");
    await eventually(
      () =>
        page.evaluate(
          (prefix) => Object.keys(localStorage).some((key) => key.startsWith(prefix)),
          PREFIX,
        ),
      true,
    );
    await page.close();
    const again = await visit("/2020-02-02");
    await ready(again);
    expect(await textOf(again)).toBe("on the train");
  });

  it("opens today", async () => {
    const { host, visit } = await setUp();
    host.fail(cut);
    const page = await visit("/");
    await ready(page);
    expect(new URL(page.url()).pathname).toBe(`/${todayIn()}`);
  });

  it("opens after 3 seconds when the server does not answer", async () => {
    const { host, visit } = await setUp();
    host.fail(hang);
    const start = Date.now();
    const page = await visit("/2020-02-02");
    const took = Date.now() - start;
    await ready(page);
    expect(took).toBeGreaterThan(2900);
    // Far above 3 seconds, because the other tests run at the same time.
    expect(took).toBeLessThan(10_000);
  });

  it("opens when the server answers with an error", async () => {
    const { host, visit } = await setUp();
    host.fail((response) => response.writeHead(503).end("broken"));
    await ready(await visit("/2020-02-02"));
  });

  it("formats, although the formatter was never used before", async () => {
    const { host, visit } = await setUp();
    host.fail(cut);
    const page = await visit("/2020-02-02");
    await ready(page);
    await page.keyboard.type("* one\n* two");
    const before = await textOf(page);
    await page.keyboard.press("ControlOrMeta+s");
    await eventually(async () => (await textOf(page)) !== before, true);
  });

  it("keeps the app's own files and nothing else", async () => {
    const { first } = await setUp();
    expect(await kept(first)).toEqual([...assets, "/versions"].toSorted());
  });

  it("sends the same security header as the server", async () => {
    const { host, first } = await setUp();
    host.fail(cut);
    const response = await first.goto(`${host.origin}/2020-02-02`);
    const policy = response?.headers()["content-security-policy"];
    expect(await readFile("public/_headers", "utf8")).toContain(
      `Content-Security-Policy: ${policy}\n`,
    );
  });
});

describe.concurrent("the login of Cloudflare Access", () => {
  it("shows when the server asks for it", async () => {
    const { host, first } = await setUp();
    const login = await hostOf(
      new Map([["/index.html", { type: "text/html", body: Buffer.from("<title>Login</title>") }]]),
    );
    host.fail((response) => response.writeHead(302, { location: `${login.origin}/login` }).end());
    await first.goto(`${host.origin}/2020-02-02`);
    expect(first.url()).toBe(`${login.origin}/login`);
  });

  it("ends even when its last step is slow", async () => {
    const { host, first } = await setUp();
    host.at("/cdn-cgi/access/authorized", (response) => {
      setTimeout(() => {
        response.writeHead(302, { location: "/2020-02-02?login=done" }).end();
      }, 4000);
    });
    await first.goto(`${host.origin}/cdn-cgi/access/authorized`);
    expect(first.url()).toBe(`${host.origin}/2020-02-02?login=done`);
  });
});

describe.concurrent("a new version of the app", () => {
  it("opens once its files are on the device, then also without a connection", async () => {
    const { host, visit } = await setUp();
    host.deploy(anotherVersion(files));
    await settled(await visit("/2020-02-02"));
    expect(await versionOf(await visit("/2020-02-02"))).toBe(2);
    host.fail(cut);
    const offline = await visit("/2020-02-02");
    expect(await versionOf(offline)).toBe(2);
    await ready(offline);
  });

  it("never leaves the page blank when only the page arrives", async () => {
    const { host, visit } = await setUp();
    const next = anotherVersion(files);
    host.deploy(next);
    for (const name of next.keys()) {
      if (name.startsWith("/assets/")) {
        host.at(name, cut);
      }
    }
    await ready(await visit("/2020-02-02"));
  });

  it("leaves an open tab of the version before its files", async () => {
    const { host, visit, first } = await setUp();
    host.deploy(anotherVersion(files));
    await settled(await visit("/2020-02-02"));
    expect(await typesFor(first)).toEqual(assets.map((name) => files.get(name)?.type));
  });

  it("leaves them also after going back to an earlier version", async () => {
    const { host, visit, first } = await setUp();
    for (const version of [anotherVersion(files), files, anotherVersion(files, 3)]) {
      host.deploy(version);
      await settled(await visit("/2020-02-02"));
    }
    expect(await typesFor(first)).toEqual(assets.map((name) => files.get(name)?.type));
  });

  it("drops the files of older versions", async () => {
    const { host, visit, first } = await setUp();
    const versions = [anotherVersion(files), anotherVersion(files, 3)];
    for (const version of versions) {
      host.deploy(version);
      await settled(await visit("/2020-02-02"));
    }
    const expected = versions.flatMap((version) =>
      [...version.keys()].filter((name) => name.startsWith("/assets/")),
    );
    await eventually(() => kept(first), [...expected, "/versions"].toSorted());
  });

  it("fetches again what another version dropped while this one was installing", async () => {
    const { host, visit, first } = await setUp();
    const next = anotherVersion(files);
    const fileOf = (start: string) =>
      [...next.keys()].find((name) => name.startsWith(`/assets/${start}`)) ?? "";
    const dropped = fileOf("index");
    const slow = fileOf("tidy_markdown");
    const gate = Promise.withResolvers<void>();
    host.at(slow, (response) => {
      const file = next.get(slow);
      void gate.promise.then(() =>
        response.writeHead(200, { "content-type": file?.type }).end(file?.body),
      );
    });
    host.deploy(next);
    await visit("/2020-02-02");
    await eventually(async () => (await kept(first)).includes(dropped), true);
    await first.evaluate(async (path) => {
      for (const name of await caches.keys()) {
        await (await caches.open(name)).delete(path);
      }
    }, dropped);
    gate.resolve();
    await settled(first);
    host.fail(cut);
    const page = await visit("/2020-02-02");
    expect(await versionOf(page)).toBe(2);
    await ready(page);
  });

  it("does not install half of a version that was replaced meanwhile", async () => {
    const { host, first, visit } = await setUp();
    const next = anotherVersion(files);
    host.deploy(
      new Map([...files, ["/sw.js", next.get("/sw.js") ?? { type: "", body: Buffer.of() }]]),
    );
    await first.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const found = new Promise((resolve) => {
        registration.addEventListener("updatefound", resolve, { once: true });
      });
      await registration.update().catch(() => undefined);
      await found;
      const { installing } = registration;
      while (installing !== null && installing.state === "installing") {
        await new Promise((resolve) => {
          installing.addEventListener("statechange", resolve, { once: true });
        });
      }
    });
    host.fail(cut);
    const page = await visit("/2020-02-02");
    expect(await versionOf(page)).toBe(1);
    await ready(page);
  });
});
