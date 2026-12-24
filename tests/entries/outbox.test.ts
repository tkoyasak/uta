import { describe, expect, it } from "vite-plus/test";
import { bodyOf } from "../../src/entities/entries/document";
import { Outbox } from "../../src/entities/entries/outbox";
import type { Post, Session } from "../../src/entities/entries/session";
import { encodeUnsent } from "../../src/entities/entries/unsent";
import { browser, page } from "../support/device";
import { diaryOnNode } from "../support/sqlite";

const DATE = "2026-01-01";
const OTHER = "2026-01-02";
const offline: Post = async () => undefined;

function server() {
  const { diary, database } = diaryOnNode();
  const history = () => database.prepare("SELECT reason, body FROM history ORDER BY id").all();
  const post: Post = async (target, request) => diary.sync(target, request);
  const body = (date = DATE) =>
    database.prepare("SELECT body FROM entries WHERE date = ?").get(date)?.body;
  return { post, body, history };
}

function write(session: Session, text: string) {
  if (session.contents.kind === "addition") {
    session.typed(session.contents.text + text);
    return;
  }
  const body = bodyOf(session.contents.document);
  body.insert(body.length, text);
  session.edited();
}

/** Types without a connection in a tab that is then closed. */
async function closedTab(device: ReturnType<typeof browser>, text: string, date = DATE) {
  const outbox = new Outbox(device.tab(offline));
  write(await outbox.openDate(date, page), text);
  outbox.leave();
}

describe("text typed without the body", () => {
  it("becomes the entry when the date has none", async () => {
    const { post, body } = server();
    const outbox = new Outbox(browser().tab(post));
    write(await outbox.openDate(DATE, page), "first");
    await outbox.flush();
    expect(body()).toBe("first");
  });

  it.each([
    ["saved", "saved\n\nadded"],
    ["saved\n", "saved\n\nadded"],
    ["saved\n\n\n", "saved\n\n\nadded"],
  ])("follows %j after a blank line", async (saved, expected) => {
    const { post, body } = server();
    const device = browser();
    const outbox = new Outbox(device.tab(post));
    write(await outbox.openDate(DATE, page), saved);
    await outbox.flush();
    await closedTab(device, "added", OTHER);
    const phone = new Outbox(browser().tab(post));
    write(await phone.openDate(DATE, page), "added");
    await phone.flush();
    expect(body()).toBe(expected);
  });
});

describe("text that a closed tab left", () => {
  it("is shown when its date is opened, also without a connection", async () => {
    const device = browser();
    const tabs = [new Outbox(device.tab(offline)), new Outbox(device.tab(offline))];
    const [first, second] = await Promise.all(tabs.map((tab) => tab.openDate(DATE, page)));
    write(first, "one");
    write(second, "two");
    for (const tab of tabs) {
      tab.leave();
    }
    const session = await new Outbox(device.tab(offline)).openDate(DATE, page);
    expect(session.contents).toEqual({ kind: "addition", text: "one\n\ntwo" });
    expect(device.texts.size).toBe(1);
  });

  it("is sent while another date is open", async () => {
    const { post, body } = server();
    const device = browser();
    await closedTab(device, "left behind");
    const outbox = new Outbox(device.tab(post));
    await outbox.openDate(OTHER, page);
    expect(await outbox.flush()).toBe("sent");
    expect(body()).toBe("left behind");
    expect(device.texts.size).toBe(0);
  });

  it("is added once when the tab that was sending it is hidden and another tab sends it", async () => {
    const { post, body } = server();
    const device = browser();
    await closedTab(device, "once");
    const answers = Promise.withResolvers<void>();
    const slow: Post = async (...request) => {
      const reply = await post(...request);
      await answers.promise;
      return reply;
    };
    const hidden = new Outbox(device.tab(slow));
    await hidden.openDate(OTHER, page);
    const sending = hidden.flush();
    await new Promise(setImmediate);
    hidden.leave();
    const opened = new Outbox(device.tab(post));
    await opened.openDate(DATE, page);
    await opened.flush();
    answers.resolve();
    await sending;
    expect(body()).toBe("once");
  });

  // Written out, not made with encodeUnsent: that would follow a change that older texts do not.
  it.each([
    [
      "edits",
      '{"version":1,"date":"2026-01-01","contents":{"kind":"edits","state":"AQEHAAQBBGJvZHkK5pyd44Go8KCutwA=","serverHas":"AQcB"}}',
    ],
    [
      "an addition",
      '{"version":1,"date":"2026-01-01","replaces":["gone"],"contents":{"kind":"addition","text":"朝と𠮷"}}',
    ],
  ])("is sent when the first version of the app left it as %s", async (_, stored) => {
    const { post, body } = server();
    const device = browser();
    device.texts.set("old", stored);
    const outbox = new Outbox(device.tab(post));
    await outbox.openDate(OTHER, page);
    await outbox.flush();
    expect(body()).toBe("朝と𠮷");
  });

  it("stays on the device when the app cannot read it", async () => {
    const { post } = server();
    const device = browser();
    device.texts.set("from a newer version", JSON.stringify({ version: 2, date: DATE }));
    const outbox = new Outbox(device.tab(post));
    await outbox.openDate(DATE, page);
    await outbox.flush();
    expect(device.texts.has("from a newer version")).toBe(true);
  });
});

describe("a tab that comes back to the front", () => {
  it("opens the date again when another tab took its text over", async () => {
    const { post, body } = server();
    const device = browser();
    const first = new Outbox(device.tab(offline));
    write(await first.openDate(DATE, page), "mine");
    first.leave();
    const second = new Outbox(device.tab(post));
    await second.openDate(DATE, page);
    await second.flush();
    expect((await first.comeBack())?.contents).toEqual({ kind: "addition", text: "" });
    expect(body()).toBe("mine");
  });

  it("keeps its text when no other tab was opened", async () => {
    const device = browser();
    const outbox = new Outbox(device.tab(offline));
    const session = await outbox.openDate(DATE, page);
    write(session, "mine");
    outbox.leave();
    expect(await outbox.comeBack()).toBeUndefined();
    expect(session.contents).toEqual({ kind: "addition", text: "mine" });
  });
});

describe("steps that overlap", () => {
  it("sends what is typed in the date that was picked last", async () => {
    const { post, body } = server();
    const device = browser();
    await closedTab(device, "left", OTHER);
    const tab = device.tab(post);
    const outbox = new Outbox({
      ...tab,
      // Another tab holds the text of the first pick for a moment.
      claim: async (key, wait) => {
        if (wait) {
          await new Promise(setImmediate);
        }
        return tab.claim(key, wait);
      },
    });
    const [, session] = await Promise.all([
      outbox.openDate(OTHER, page),
      outbox.openDate(DATE, page),
    ]);
    write(session, "last pick");
    expect(await outbox.flush()).toBe("sent");
    expect(body()).toBe("last pick");
  });

  it("leaves the text to other tabs when the tab is hidden while it opens the date", async () => {
    const device = browser();
    await closedTab(device, "mine");
    const outbox = new Outbox(device.tab(offline));
    const opening = outbox.openDate(DATE, page);
    outbox.leave();
    await opening;
    const session = await new Outbox(device.tab(offline)).openDate(DATE, page);
    expect(session.contents).toEqual({ kind: "addition", text: "mine" });
  });

  it("opens a date with the text that it is still sending in the background", async () => {
    const device = browser();
    await closedTab(device, "yesterday");
    const outbox = new Outbox(device.tab(() => new Promise(() => {})));
    await outbox.openDate(OTHER, page);
    void outbox.flush();
    await new Promise(setImmediate);
    const session = await outbox.openDate(DATE, page);
    expect(session.contents).toEqual({ kind: "addition", text: "yesterday" });
  });

  it("does not let a late answer remove text that another tab typed since", async () => {
    const { post } = server();
    const device = browser();
    const answers = Promise.withResolvers<void>();
    let online = true;
    const first = new Outbox(
      device.tab(async (...request) => (online ? post(...request) : undefined)),
    );
    const session = await first.openDate(DATE, page);
    await first.flush();
    online = false;
    write(session, "one");
    first.leave();
    const sender = new Outbox(
      device.tab(async (...request) => {
        const reply = await post(...request);
        await answers.promise;
        return reply;
      }),
    );
    await sender.openDate(OTHER, page);
    const sending = sender.flush();
    await new Promise(setImmediate);
    sender.leave();
    await first.comeBack();
    write(session, " two");
    const kept = [...device.texts.values()];
    answers.resolve();
    await sending;
    expect([...device.texts.values()]).toEqual(kept);
  });

  it("adds a text once when the tab that took it over died half-way", async () => {
    const { post, body } = server();
    const device = browser();
    const first = new Outbox(device.tab(offline));
    write(await first.openDate(DATE, page), "mine");
    first.leave();
    const [old] = device.texts.keys();
    device.texts.set("taken over", encodeUnsent(DATE, { kind: "addition", text: "mine" }, [old]));
    expect((await first.comeBack())?.contents).toEqual({ kind: "addition", text: "mine" });
    first.leave();
    const next = new Outbox(device.tab(post));
    await next.openDate(DATE, page);
    await next.flush();
    expect(body()).toBe("mine");
  });
});

it("gives the text up when the tab is hidden again before it has come back", async () => {
  const device = browser();
  const first = new Outbox(device.tab(offline));
  write(await first.openDate(DATE, page), "mine");
  first.leave();
  const back = first.comeBack();
  first.leave();
  await back;
  const session = await new Outbox(device.tab(offline)).openDate(DATE, page);
  expect(session.contents).toEqual({ kind: "addition", text: "mine" });
});

describe("edits made apart", () => {
  it("leave both sides in the history when the device opens with unsent edits", async () => {
    const { post, history } = server();
    const connection = { online: true };
    const device = browser();
    const post2: Post = async (...request) => (connection.online ? post(...request) : undefined);
    const mac = new Outbox(device.tab(post2));
    const session = await mac.openDate(DATE, page);
    write(session, "10:30");
    await mac.flush();
    connection.online = false;
    write(session, " late");
    mac.leave();
    const phone = new Outbox(browser().tab(post));
    const other = await phone.openDate(DATE, page);
    await phone.flush();
    write(other, " early");
    await phone.flush();
    connection.online = true;
    const again = new Outbox(device.tab(post));
    await again.openDate(DATE, page);
    await again.flush();
    expect(history().slice(-2)).toEqual([
      { reason: "merge-server", body: "10:30 early" },
      { reason: "merge-device", body: "10:30 late" },
    ]);
  });

  it("leave both sides in the history when the user types while the other side arrives", async () => {
    const { post, history } = server();
    const mac = new Outbox(
      browser().tab(async (...request) => {
        const reply = await post(...request);
        await new Promise(setImmediate);
        return reply;
      }),
    );
    const session = await mac.openDate(DATE, page);
    write(session, "lunch");
    await mac.flush();
    const phone = new Outbox(browser().tab(post));
    const other = await phone.openDate(DATE, page);
    await phone.flush();
    write(other, " A");
    await phone.flush();
    const reading = mac.flush();
    write(session, " B");
    await reading;
    await mac.flush();
    expect(history().slice(-2)).toEqual([
      { reason: "merge-server", body: "lunch A" },
      { reason: "merge-device", body: "lunch B" },
    ]);
  });
});

it("goes on sending when a text on the device is damaged", async () => {
  const { post, body } = server();
  const device = browser();
  device.texts.set(
    "damaged",
    JSON.stringify({ version: 1, date: DATE, contents: { kind: "edits", state: "AAAA~" } }),
  );
  const outbox = new Outbox(device.tab(post));
  write(await outbox.openDate(DATE, page), "fine");
  expect(await outbox.flush()).toBe("sent");
  expect(body()).toBe("fine");
  expect(device.texts.has("damaged")).toBe(true);
});

describe("a device that keeps nothing", () => {
  it("sends edits of a date that is no longer open when the user leaves", async () => {
    const { post, body } = server();
    let online = true;
    const outbox = new Outbox(
      browser().tab(async (...request) => (online ? post(...request) : undefined), { full: true }),
    );
    const session = await outbox.openDate(DATE, page);
    await outbox.flush();
    online = false;
    write(session, "unsent");
    await outbox.openDate(OTHER, page);
    online = true;
    outbox.leave();
    await new Promise(setImmediate);
    expect(body()).toBe("unsent");
  });

  it("does not show a closed date's body in the page of another date", async () => {
    const { post } = server();
    let online = false;
    let shown = 0;
    const watching = { ...page, loaded: () => void (shown += 1) };
    const outbox = new Outbox(
      browser().tab(async (...request) => (online ? post(...request) : undefined), { full: true }),
    );
    write(await outbox.openDate(DATE, watching), "A");
    await outbox.openDate(OTHER, page);
    online = true;
    await outbox.flush();
    expect(shown).toBe(0);
  });

  it("still sends, also for a date that is no longer open", async () => {
    const { post, body } = server();
    let online = false;
    const outbox = new Outbox(
      browser().tab(async (...request) => (online ? post(...request) : undefined), { full: true }),
    );
    write(await outbox.openDate(DATE, page), "only in this tab");
    await outbox.openDate(OTHER, page);
    expect(outbox.losesText).toBe(true);
    online = true;
    await outbox.flush();
    expect(body()).toBe("only in this tab");
    expect(outbox.losesText).toBe(false);
  });
});

it("keeps text of a date that the server refuses because it is later than today", async () => {
  const { post } = server();
  const device = browser();
  const outbox = new Outbox(device.tab(post));
  write(await outbox.openDate("9999-01-01", page), "from a fast clock");
  expect(await outbox.flush()).toBe("refused");
  expect(device.texts.size).toBe(1);
});
