import fc from "fast-check";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { bodyOf } from "../../src/entities/entries/document";
import { Outbox } from "../../src/entities/entries/outbox";
import { browser, page } from "../support/device";
import { Steps, simulate } from "../support/simulation";
import { bodyOnServer, post, request, startWorker } from "../support/worker";

let worker: Awaited<ReturnType<typeof startWorker>>;
beforeAll(async () => {
  worker = await startWorker();
}, 60_000);
afterAll(() => worker.stop());

/** A date that no other run has used. */
let days = 0;
const newDate = () => new Date(Date.UTC(2000, 0, (days += 1))).toISOString().slice(0, 10);

const marks = (name: string, count: number) =>
  Array.from({ length: count }, (_, index) => `<${name}${index}>`);

it.concurrent.each([1, 2, 3, 4])(
  "loses and doubles nothing over HTTP (part %i)",
  async () => {
    const result = await fc.check(
      fc.asyncProperty(Steps, (steps) =>
        simulate(steps, { post, dates: [newDate(), newDate()], bodyOnServer }),
      ),
      { numRuns: 25, endOnFailure: true },
    );
    expect(result.failed, String(result.errorInstance) + fc.defaultReportMessage(result)).toBe(
      false,
    );
  },
  120_000,
);

it("still has every confirmed edit after it is killed during saves", async () => {
  const dates = [newDate(), newDate(), newDate()];
  const writers = await Promise.all(
    [0, 1, 2, 3, 4, 5].map(async (index) => {
      const date = dates[index % dates.length];
      const outbox = new Outbox(browser().tab(post));
      const session = await outbox.openDate(date, page);
      await outbox.flush();
      return { date, outbox, session, name: "ABCDEF"[index], typed: 0, confirmed: 0 };
    }),
  );
  let cutOff = 0;
  for (let round = 0; round < 3; round += 1) {
    let running = true;
    const work = writers.map(async (writer) => {
      while (running) {
        const { contents } = writer.session;
        if (contents.kind !== "edits") {
          throw new Error("The body was not loaded");
        }
        const body = bodyOf(contents.document);
        body.insert(body.length, `<${writer.name}${writer.typed}>`);
        writer.typed += 1;
        writer.session.edited();
        const { typed } = writer;
        if ((await writer.outbox.flush()) === "sent") {
          writer.confirmed = typed;
        } else {
          cutOff += 1;
          await new Promise((resolve) => {
            setTimeout(resolve, 50);
          });
        }
      }
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 1000 + round * 137);
    });
    const restarted = worker.restart();
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    running = false;
    await Promise.all([restarted, ...work]);
    for (const { date, name, confirmed } of writers) {
      const body = await bodyOnServer(date);
      expect(marks(name, confirmed).filter((mark) => !body.includes(mark))).toEqual([]);
    }
  }
  expect(cutOff).toBeGreaterThan(0);

  for (let round = 0; round < 3; round += 1) {
    for (const { outbox } of writers) {
      await outbox.flush();
    }
  }
  for (const { date, name, typed, session } of writers) {
    const body = await bodyOnServer(date);
    expect(marks(name, typed).filter((mark) => body.split(mark).length !== 2)).toEqual([]);
    expect(session.contents.kind === "edits" && bodyOf(session.contents.document).toString()).toBe(
      body,
    );
  }
}, 120_000);

it.each([
  ["another website", { "sec-fetch-site": "cross-site" }],
  ["another subdomain", { "sec-fetch-site": "same-site" }],
  ["a client that does not say where it comes from", {}],
])("refuses a request from %s", async (_, headers) => {
  const response = await request("/api/entries/today", { method: "POST", headers, body: "{}" });
  expect(response.status).toBe(403);
});

it.each([
  ["a path that does not exist", "POST", "/api/nope", 404],
  ["reading by GET", "GET", "/api/entries/today", 404],
  ["something that is not a date", "POST", "/api/entries/2026-02-30", 400],
  ["a body that is not a request", "POST", "/api/entries/today", 400],
  ["a body that is not JSON", "POST", "/api/entries/today", 400, "{"],
  ["a body that is not a range of dates", "POST", "/api/dates", 400],
  ["a body that is not a search", "POST", "/api/search", 400],
])("refuses %s", async (_, method, path, status, body = "{}") => {
  const response = await request(path, {
    method,
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    ...(method === "POST" && { body }),
  });
  expect(response.status).toBe(status);
});
