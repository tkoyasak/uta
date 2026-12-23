import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { Autosave } from "../../src/entities/entries/autosave";
import type { Trouble } from "../../src/entities/entries/autosave";
import { Outbox } from "../../src/entities/entries/outbox";
import type { Page, Post } from "../../src/entities/entries/session";
import { browser, page } from "../support/device";
import { diaryOnNode } from "../support/sqlite";

const DATE = "2026-01-01";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setUp({ shown = page, date = DATE }: { shown?: Page; date?: string } = {}) {
  const { diary, database } = diaryOnNode();
  const connection = { online: true, delay: 0 };
  const post: Post = async (target, request) => {
    const reply = connection.online ? diary.sync(target, request) : undefined;
    await new Promise((resolve) => {
      setTimeout(resolve, connection.delay);
    });
    return reply;
  };
  const troubles: Array<Trouble> = [];
  const autosave = new Autosave({
    outbox: new Outbox(browser().tab(post)),
    onTrouble: (trouble) => troubles.push(trouble),
  });
  const session = await autosave.openDate(date, shown);
  const type = (text: string) => {
    if (session.contents.kind === "addition") {
      session.typed(session.contents.text + text);
    } else {
      session.contents.document.getText("body").insert(0, text);
      session.edited();
    }
    autosave.changed();
  };
  const body = () => database.prepare("SELECT body FROM entries").get()?.body;
  const trouble = () => troubles.at(-1);
  await vi.advanceTimersByTimeAsync(0);
  return { autosave, connection, type, body, trouble };
}

it("saves one second after typing stops", async () => {
  const { type, body } = await setUp();
  type("a");
  await vi.advanceTimersByTimeAsync(900);
  type("b");
  await vi.advanceTimersByTimeAsync(900);
  expect(body()).toBeUndefined();
  await vi.advanceTimersByTimeAsync(200);
  expect(body()).toBe("ba");
});

it("saves what was typed while a save was under way", async () => {
  const { connection, type, body } = await setUp();
  connection.delay = 3000;
  type("a");
  await vi.advanceTimersByTimeAsync(1500);
  type("b");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(body()).toBe("ba");
});

it("waits with an automatic save until a conversion ends, but not when the user leaves", async () => {
  const waiting: Array<() => void> = [];
  let converting = false;
  const { autosave, type, body } = await setUp({
    shown: {
      whenIdle: (apply) => {
        if (converting) {
          waiting.push(apply);
        } else {
          apply();
        }
      },
      loaded: () => {},
    },
  });
  converting = true;
  type("か");
  await vi.advanceTimersByTimeAsync(5000);
  expect(body()).toBeUndefined();
  autosave.leave();
  await vi.advanceTimersByTimeAsync(0);
  expect(body()).toBe("か");
});

it("says that text cannot be sent after 30 seconds, and stops saying it once it is sent", async () => {
  const { connection, type, body, trouble } = await setUp();
  connection.online = false;
  type("a");
  await vi.advanceTimersByTimeAsync(20_000);
  expect(trouble()?.unsendable).toBe(false);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(trouble()?.unsendable).toBe(true);
  connection.online = true;
  await vi.advanceTimersByTimeAsync(6000);
  expect(body()).toBe("a");
  expect(trouble()?.unsendable).toBe(false);
});

it("says that text cannot be sent when a request hangs", async () => {
  const { connection, type, trouble } = await setUp();
  connection.delay = 100_000;
  type("a");
  await vi.advanceTimersByTimeAsync(30_000);
  expect(trouble()?.unsendable).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(trouble()?.unsendable).toBe(true);
});

it("says at once that the server refused the text", async () => {
  const { type, trouble } = await setUp({ date: "9999-01-01" });
  type("a");
  await vi.advanceTimersByTimeAsync(1500);
  expect(trouble()?.unsendable).toBe(true);
});
