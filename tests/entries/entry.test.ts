import { describe, expect, it } from "vite-plus/test";
import { MAX_BODY_BYTES } from "../../src/lib/body";
import { openEntry } from "../../src/web/entries/entry";
import { EARLIER, TODAY, createWorld, openTab, pause } from "../support/world";
import type { Tab, World } from "../support/world";

const draftOf = (tab: Tab, date = TODAY) => tab.device.drafts.read(date);

/** A date that another device changed while `mine` was typed here. */
async function conflicting(world: World, mine = "mine", theirs = "theirs") {
  const opened = await openTab(world);
  await world.writeElsewhere(theirs);
  opened.entry.edit(mine);
  await pause(world);
  return opened;
}

/** A page whose text "mine" is stored, without knowing it, and "mine, theirs" on top of that. */
async function builtUpon(world: World) {
  const opened = await openTab(world);
  opened.entry.edit("mine");
  await world.wait(1000);
  await world.deliver();
  await world.loseReply();
  await world.writeElsewhere("mine, theirs");
  return opened;
}

/** The first tab has saved "a", the second one "ab" on top and then undone the "b". */
async function undoneInSecond(world: World) {
  const { tab, entry: first, device } = await openTab(world);
  first.edit("a");
  await world.wait(1000);
  await world.deliver();
  await world.loseReply();
  const crashing = device.tab();
  const second = crashing.open(TODAY);
  await world.deliver();
  await world.reply();
  second.edit("ab");
  second.leave();
  await world.deliver();
  await world.loseReply();
  second.edit("a");
  first.comeBack();
  crashing.kill();
  return { tab, first, device };
}

describe("loading", () => {
  it("shows the server's today, whatever day the device thinks it is", async () => {
    const world = createWorld();
    world.today = "2031-07-08";
    const { entry } = await openTab(world, "today");
    expect(entry.state).toMatchObject({ kind: "open", date: "2031-07-08", today: "2031-07-08" });
  });

  it("takes no typing before the body has arrived", async () => {
    const world = createWorld();
    const tab = world.device().tab();
    const entry = tab.open(TODAY);
    entry.edit("too early");
    await world.settle();
    expect(entry.state).toMatchObject({ body: "" });
    expect(draftOf(tab)).toBeUndefined();
  });

  it("says that it failed, and tries again by itself until it works", async () => {
    const world = createWorld();
    const entry = world.device().tab().open(TODAY);
    await world.drop();
    expect(entry.state).toEqual({ kind: "loading", failed: true });
    for (let attempt = 0; attempt < 6; attempt++) {
      await world.wait(8000);
      await world.drop();
    }
    await world.wait(8000);
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open" });
  });

  it("tries again at once when the page comes back", async () => {
    const world = createWorld();
    const entry = world.device().tab().open(TODAY);
    await world.drop();
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open" });
  });

  it("does not show an answer from before the page was left once it has come back", async () => {
    const world = createWorld();
    const entry = world.device().tab().open(TODAY);
    await world.deliver();
    await world.writeElsewhere("written meanwhile");
    entry.comeBack();
    await world.reply();
    expect(entry.state).toMatchObject({ kind: "loading" });
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "written meanwhile" });
  });

  it("gives up on a request that gets no answer, and takes the answer of the next one", async () => {
    const world = createWorld();
    const entry = world.device().tab().open(TODAY);
    await world.wait(10_000);
    expect(entry.state).toEqual({ kind: "loading", failed: true });
    await world.deliver(1);
    await world.reply();
    expect(entry.state).toMatchObject({ kind: "open" });
  });

  it("does not wait for a lock that the browser refuses", async () => {
    const world = createWorld();
    const { deps } = world.device().tab();
    const refusing = { request: () => Promise.reject(new Error("SecurityError")) };
    const entry = openEntry(TODAY, { ...deps, locks: refusing });
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open" });
  });

  it("stays on its date when a later attempt is answered after midnight", async () => {
    const world = createWorld();
    const { entry } = await openTab(world, "today");
    world.today = "2026-01-03";
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ date: TODAY, today: "2026-01-03" });
  });
});

describe("saving", () => {
  it("starts one second after typing stops, and keeps a draft until the server confirms", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    await world.wait(999);
    entry.edit("ab");
    await world.wait(999);
    expect(world.requests).toHaveLength(0);
    expect(draftOf(tab)).toMatchObject({ body: "ab" });
    await world.wait(1);
    expect(world.requests).toHaveLength(1);
    await world.deliver();
    expect(draftOf(tab)).toMatchObject({ body: "ab" });
    await world.reply();
    expect(await world.body(TODAY)).toBe("ab");
    expect(draftOf(tab)).toBeUndefined();
    await world.wait(60_000);
    expect(world.requests).toHaveLength(0);
  });

  it("sends nothing when the text is undone before it was sent", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    entry.edit("");
    await pause(world);
    expect(world.writes).toEqual([]);
    expect(draftOf(tab)).toBeUndefined();
  });

  it("saves text that is undone while it is on the way", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("");
    await world.settle();
    expect(draftOf(tab)).toMatchObject({ body: "" });
    await pause(world);
    expect(await world.body(TODAY)).toBe("");
    expect(draftOf(tab)).toBeUndefined();
  });

  it("goes on with what was typed while a save was on the way", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("ab");
    await world.settle();
    expect(draftOf(tab)).toMatchObject({ body: "ab" });
    await pause(world);
    expect(await world.body(TODAY)).toBe("ab");
    expect(draftOf(tab)).toBeUndefined();
  });

  it("starts at once, with keepalive, when the page is left", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    entry.leave();
    expect(world.requests).toMatchObject([{ leaving: true, save: { body: "a" } }]);
  });

  it("sends a blank body, which the server stores as empty", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("\n ");
    await pause(world);
    expect(await world.body(TODAY)).toBe("");
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ body: "\n " });
    expect(draftOf(tab)).toBeUndefined();
  });

  it("is tried again with a short back-off until it works, with the same version", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    const [first] = world.requests;
    for (const delay of [1000, 2000, 4000, 8000, 8000, 8000]) {
      await world.drop();
      await world.wait(delay - 1);
      expect(world.requests).toHaveLength(0);
      await world.wait(1);
      expect(world.requests).toHaveLength(1);
      expect(world.requests[0]?.save).toEqual(first?.save);
    }
    await world.settle();
    expect(await world.body(TODAY)).toBe("a");
  });

  it("is tried again when no answer comes", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(11_000);
    expect(world.requests).toHaveLength(2);
  });

  it("is tried again at once when the page comes back", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    await world.drop();
    entry.comeBack();
    await world.settle();
    expect(await world.body(TODAY)).toBe("a");
  });

  it("builds only on the confirmed version after a confirmation", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("first");
    await pause(world);
    entry.edit("a");
    await pause(world);
    const { version } = await world.stored(TODAY);
    entry.edit("ab");
    await world.wait(1000);
    expect(world.requests[0]?.save?.replaces).toEqual([version]);
  });

  it("does not take its own save without a reply for a conflict", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    await world.deliver();
    await world.loseReply();
    entry.edit("ab");
    entry.leave();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open" });
    expect(await world.body(TODAY)).toBe("ab");
  });

  it("ignores the refusal of an older save that arrives late", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("ab");
    entry.leave();
    await world.deliver(1);
    await world.deliver(0);
    await world.reply(1);
    expect(entry.state).toMatchObject({ kind: "open" });
    await world.settle();
    expect(await world.body(TODAY)).toBe("ab");
  });

  it("ignores a refusal that arrives after later saves were confirmed", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("ab");
    entry.leave();
    await world.deliver(1);
    await world.deliver(0);
    await world.reply(0);
    entry.edit("abc");
    await world.wait(1000);
    await world.deliver();
    await world.reply(1);
    // The reply to the first save, which names the version of the second one.
    await world.reply(0);
    expect(entry.state).toMatchObject({ kind: "open", body: "abc" });
    expect(await world.body(TODAY)).toBe("abc");
  });

  it("keeps building on a newer save when an older one is confirmed", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("ab");
    entry.leave();
    await world.deliver(0);
    await world.reply(0);
    await world.deliver(0);
    entry.edit("abc");
    entry.leave();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open" });
    expect(await world.body(TODAY)).toBe("abc");
  });

  it("does not count an older confirmation for text typed since", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("ab");
    entry.leave();
    await world.deliver(0);
    await world.reply(0);
    expect(draftOf(tab)).toMatchObject({ body: "ab" });
  });
});

describe("the message about unsaved text", () => {
  it("shows after 30 seconds without a save, and goes once the text is saved", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    for (let attempt = 0; attempt < 4; attempt++) {
      await world.drop();
      await world.wait(8000);
    }
    expect(entry.state).toMatchObject({ late: true });
    await world.settle();
    expect(entry.state).toMatchObject({ late: false });
  });

  it("does not show while saves are confirmed", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    for (let second = 1; second <= 40; second++) {
      entry.edit(`${second}`);
      await pause(world);
    }
    expect(entry.state).toMatchObject({ late: false });
  });

  it("does not show once nothing is left to save", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await pause(world);
    await world.writeElsewhere("a");
    entry.edit("ab");
    await world.wait(1000);
    entry.compose(true);
    await world.settle();
    entry.edit("a");
    entry.compose(false);
    await world.wait(30_000);
    expect(entry.state).toMatchObject({ late: false });
  });

  it("shows for a save that the server can never accept, and the draft stays", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    world.today = EARLIER;
    entry.edit("a");
    for (let attempt = 0; attempt < 6; attempt++) {
      await world.wait(8000);
      await world.settle();
    }
    expect(entry.state).toMatchObject({ kind: "open", body: "a", late: true });
    expect(draftOf(tab)).toMatchObject({ body: "a" });
  });
});

describe("a body longer than the server stores", () => {
  const tooLong = "a".repeat(MAX_BODY_BYTES + 1);

  it("is not sent, says so, and keeps its draft until it is short enough", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit(tooLong);
    await world.wait(60_000);
    entry.leave();
    expect(world.requests).toHaveLength(0);
    expect(entry.state).toMatchObject({ kind: "open", tooLong: true, late: false });
    expect(draftOf(tab)).toMatchObject({ body: tooLong });
    expect(entry.kept()).toBe(true);
    entry.edit(tooLong.slice(1));
    expect(entry.state).toMatchObject({ tooLong: false });
    await pause(world);
    expect(await world.body(TODAY)).toBe(tooLong.slice(1));
    expect(draftOf(tab)).toBeUndefined();
  });

  it("stays in its draft when the page opens with it, or goes to another date", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit(tooLong);
    entry.close();
    await world.settle();
    const again = device.tab().open(TODAY);
    await world.settle();
    expect(again.state).toMatchObject({ kind: "open", body: tooLong, tooLong: true });
    expect(world.requests).toHaveLength(0);
    expect(draftOf(tab)).toMatchObject({ body: tooLong });
    expect(await world.body(TODAY)).toBe("");
  });
});

describe("Japanese conversion", () => {
  it("holds back saving until it ends", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.compose(true);
    entry.edit("に");
    await world.wait(5000);
    expect(world.requests).toHaveLength(0);
    entry.edit("日");
    entry.compose(false);
    await world.wait(1000);
    expect(world.requests).toMatchObject([{ save: { body: "日" } }]);
  });

  it("holds back a retry until it ends", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    await world.drop();
    entry.compose(true);
    await world.wait(5000);
    expect(world.requests).toHaveLength(0);
    entry.compose(false);
    await world.wait(1000);
    expect(world.requests).toHaveLength(1);
  });

  it("holds back a retry to show the server's text until it ends", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.comeBack();
    await world.drop();
    entry.compose(true);
    await world.wait(5000);
    entry.compose(false);
    await world.settle();
    expect(entry.state).toMatchObject({ body: "theirs" });
  });

  it("holds back the server's text until it ends", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.compose(true);
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ body: "" });
    entry.compose(false);
    expect(entry.state).toMatchObject({ body: "theirs" });
  });

  it("drops the server's text if something was typed", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.compose(true);
    entry.comeBack();
    await world.settle();
    entry.edit("私");
    entry.compose(false);
    expect(entry.state).toMatchObject({ body: "私" });
  });

  it("holds back a conflict until it ends", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.edit("a");
    await world.wait(1000);
    entry.compose(true);
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open" });
    entry.compose(false);
    expect(entry.state).toMatchObject({ kind: "conflict" });
  });
});

describe("coming back", () => {
  it("shows the server's current body if nothing is unsaved", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "theirs" });
    entry.edit("theirs and mine");
    await pause(world);
    expect(await world.body(TODAY)).toBe("theirs and mine");
  });

  it("asks again until it has the server's body", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.comeBack();
    await world.drop();
    await world.wait(1000);
    await world.settle();
    expect(entry.state).toMatchObject({ body: "theirs" });
  });

  it("does not put the server's body over text typed while it was on the way", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.comeBack();
    entry.edit("mine");
    await world.settle();
    expect(entry.state).toMatchObject({ body: "mine" });
  });

  it("does not put an older body over text saved while it was on the way", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.comeBack();
    await world.deliver();
    entry.edit("mine");
    await world.wait(1000);
    await world.deliver();
    await world.reply(1);
    await world.reply(0);
    expect(entry.state).toMatchObject({ body: "mine" });
  });

  it("shows the server's current body once what was unsaved is confirmed", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("mine");
    entry.leave();
    await world.deliver();
    await world.writeElsewhere("mine, theirs");
    entry.comeBack();
    // The answer from before the page was left.
    await world.reply();
    expect(entry.state).toMatchObject({ body: "mine" });
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "mine, theirs" });
  });

  it("asks again for the server's body if typing that was undone outdated the answer", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("theirs");
    entry.comeBack();
    entry.edit("a");
    entry.edit("");
    await world.settle();
    expect(entry.state).toMatchObject({ body: "theirs" });
  });

  it("does not ask for the server's body after an ordinary save", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.comeBack();
    await world.settle();
    entry.edit("a");
    await world.wait(1000);
    await world.deliver();
    await world.reply();
    await world.wait(60_000);
    expect(world.requests).toHaveLength(0);
  });

  it("does not put an older answer over a newer one", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    await world.writeElsewhere("older");
    entry.comeBack();
    await world.deliver();
    await world.writeElsewhere("theirs");
    entry.comeBack();
    await world.deliver();
    await world.reply(1);
    await world.reply(0);
    expect(entry.state).toMatchObject({ body: "theirs" });
  });
});

describe("a conflict", () => {
  it("shows both texts, keeps the draft and stops saving", async () => {
    const world = createWorld();
    const { tab, entry } = await conflicting(world);
    expect(entry.state).toMatchObject({ kind: "conflict", body: "mine", serverBody: "theirs" });
    entry.edit("mine, longer");
    entry.leave();
    entry.comeBack();
    await world.wait(60_000);
    expect(world.requests).toHaveLength(0);
    expect(draftOf(tab)).toMatchObject({ body: "mine, longer" });
    expect(entry.state).toMatchObject({ body: "mine, longer" });
  });

  it("replaces the server's body if the user keeps this text", async () => {
    const world = createWorld();
    const { tab, entry } = await conflicting(world);
    entry.replaceServer();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "mine" });
    expect(await world.body(TODAY)).toBe("mine");
    expect(draftOf(tab)).toBeUndefined();
  });

  it("does not ask again if the page closed before the chosen text arrived", async () => {
    const world = createWorld();
    const { tab, entry, device } = await conflicting(world);
    entry.replaceServer();
    tab.kill();
    await world.drop();
    const { entry: reopened } = await openTab(world, TODAY, device);
    expect(reopened.state).toMatchObject({ kind: "open", body: "mine" });
    expect(await world.body(TODAY)).toBe("mine");
  });

  it("asks again if the server changed once more before the user chose", async () => {
    const world = createWorld();
    const { entry } = await conflicting(world);
    await world.writeElsewhere("theirs again");
    entry.replaceServer();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "conflict", serverBody: "theirs again" });
    expect(await world.body(TODAY)).toBe("theirs again");
  });

  it("loads the server's body if the user drops this text, and forgets the draft", async () => {
    const world = createWorld();
    const { tab, entry } = await conflicting(world);
    entry.loadServer();
    expect(entry.state).toMatchObject({ kind: "open", body: "theirs" });
    expect(draftOf(tab)).toBeUndefined();
    entry.edit("theirs and more");
    await pause(world);
    expect(await world.body(TODAY)).toBe("theirs and more");
  });

  it("ends with the newest body if the page came back since the server's body was shown", async () => {
    const world = createWorld();
    const { entry } = await conflicting(world);
    await world.writeElsewhere("theirs again");
    entry.comeBack();
    entry.loadServer();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "theirs again" });
  });

  it("is not raised when the same text was only saved again under a new version", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    await pause(world);
    await world.writeElsewhere("a");
    entry.edit("ab");
    await pause(world);
    expect(entry.state).toMatchObject({ kind: "open" });
    expect(await world.body(TODAY)).toBe("ab");
  });

  it("is not raised when the server already holds the same text", async () => {
    const world = createWorld();
    const { entry } = await conflicting(world, "same", "same");
    expect(entry.state).toMatchObject({ kind: "open", body: "same" });
  });

  it("is found again after a reload", async () => {
    const world = createWorld();
    const { tab, device } = await conflicting(world);
    tab.kill();
    const { entry } = await openTab(world, TODAY, device);
    expect(entry.state).toMatchObject({ kind: "conflict", body: "mine", serverBody: "theirs" });
  });
});

describe("a draft of an earlier page", () => {
  it("is shown and saved without a question", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("unsent");
    tab.kill();
    const { entry: reopened } = await openTab(world, "today", device);
    expect(reopened.state).toMatchObject({ kind: "open", body: "unsent" });
    expect(await world.body(TODAY)).toBe("unsent");
    expect(device.drafts.read(TODAY)).toBeUndefined();
  });

  it("is not a conflict if the page closed before the reply to its save", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    await world.deliver();
    entry.edit("ab");
    tab.kill();
    const { entry: reopened } = await openTab(world, TODAY, device);
    expect(reopened.state).toMatchObject({ kind: "open", body: "ab" });
    expect(await world.body(TODAY)).toBe("ab");
  });

  it("is not a conflict if its save arrives after the reload", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    tab.kill();
    const reopened = device.tab().open(TODAY);
    await world.deliver(1);
    await world.reply();
    await world.deliver(0);
    await world.settle();
    expect(reopened.state).toMatchObject({ kind: "open", body: "a" });
  });

  it("is not a conflict if its save arrives after the reload and typing goes on", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    tab.kill();
    const reopened = device.tab().open(TODAY);
    await world.deliver(1);
    await world.reply();
    await world.deliver(0);
    reopened.edit("ab");
    await world.settle();
    await pause(world);
    expect(reopened.state).toMatchObject({ kind: "open" });
    expect(await world.body(TODAY)).toBe("ab");
  });

  it("is dropped without a save if the server has its body", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    await world.deliver();
    tab.kill();
    const writes = world.writes.length;
    await openTab(world, TODAY, device);
    expect(device.drafts.read(TODAY)).toBeUndefined();
    expect(world.writes).toHaveLength(writes);
  });

  it("is saved although the server has its body, while an older save is still on the way", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("a");
    await world.wait(1000);
    entry.edit("");
    tab.kill();
    const reopened = device.tab().open(TODAY);
    await world.deliver(1);
    await world.reply();
    await world.deliver(1);
    await world.reply();
    // The save of "a", which the undo came after.
    await world.deliver(0);
    await world.settle();
    expect(await world.body(TODAY)).toBe("");
    expect(reopened.state).toMatchObject({ body: "" });
  });

  it("is loaded again if it was saved while the answer was on its way", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("left over");
    tab.kill();
    const fresh = device.tab();
    const reopened = fresh.open("today");
    await world.deliver();
    const other = device.tab();
    other.saveLeftovers();
    await world.flush();
    await world.deliver();
    await world.reply(1);
    await world.reply(0);
    await world.settle();
    expect(reopened.state).toMatchObject({ kind: "open", body: "left over" });
  });
});

describe("text that another device built on after the reply to its save was lost", () => {
  it("gives way to what the other device made of it", async () => {
    const world = createWorld();
    const { tab, entry } = await builtUpon(world);
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "mine, theirs", late: false });
    expect(draftOf(tab)).toBeUndefined();
    entry.edit("mine, theirs, mine");
    await pause(world);
    expect(await world.body(TODAY)).toBe("mine, theirs, mine");
  });

  it("gives way after a reload", async () => {
    const world = createWorld();
    const { tab, device } = await builtUpon(world);
    tab.kill();
    const { entry } = await openTab(world, TODAY, device);
    expect(entry.state).toMatchObject({ kind: "open", body: "mine, theirs" });
    expect(device.drafts.read(TODAY)).toBeUndefined();
  });

  it("gives way after a reload if typing on was undone before it was sent", async () => {
    const world = createWorld();
    const { tab, entry: before, device } = await builtUpon(world);
    before.edit("mine, more");
    before.edit("mine");
    tab.kill();
    const { entry } = await openTab(world, TODAY, device);
    expect(entry.state).toMatchObject({ kind: "open", body: "mine, theirs" });
  });

  it("gives way if the other device took it back", async () => {
    const world = createWorld();
    const { entry } = await builtUpon(world);
    await world.writeElsewhere("");
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "" });
  });

  it("gives way after a reload if it was chosen in a conflict", async () => {
    const world = createWorld();
    const { tab, entry: before, device } = await conflicting(world);
    before.replaceServer();
    await world.deliver();
    tab.kill();
    await world.writeElsewhere("mine, theirs");
    const { entry } = await openTab(world, TODAY, device);
    expect(entry.state).toMatchObject({ kind: "open", body: "mine, theirs" });
  });

  it("gives way once a conversion ends", async () => {
    const world = createWorld();
    const { entry } = await builtUpon(world);
    entry.comeBack();
    entry.compose(true);
    await world.settle();
    expect(entry.state).toMatchObject({ body: "mine" });
    entry.compose(false);
    expect(entry.state).toMatchObject({ kind: "open", body: "mine, theirs" });
  });

  it("gives way when its date is left", async () => {
    const world = createWorld();
    const { tab, entry } = await builtUpon(world);
    entry.close();
    await world.settle();
    expect(draftOf(tab)).toBeUndefined();
    expect(await world.body(TODAY)).toBe("mine, theirs");
  });

  it("is a conflict if the user typed on", async () => {
    const world = createWorld();
    const { entry } = await builtUpon(world);
    entry.edit("mine, more");
    await pause(world);
    expect(entry.state).toMatchObject({ kind: "conflict", serverBody: "mine, theirs" });
  });

  it("is a conflict if the user typed on while the answer was on the way", async () => {
    const world = createWorld();
    const { entry } = await builtUpon(world);
    entry.comeBack();
    entry.edit("mine, more");
    await pause(world);
    expect(entry.state).toMatchObject({ kind: "conflict", serverBody: "mine, theirs" });
  });

  it("is a conflict if the other device saved more often than the server remembers", async () => {
    const world = createWorld();
    const { entry } = await builtUpon(world);
    for (let save = 0; save < 1000; save++) {
      await world.writeElsewhere(`mine, theirs ${save}`);
    }
    entry.comeBack();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "conflict", serverBody: "mine, theirs 999" });
  });
});

describe("leaving the date", () => {
  it("saves at once, and nothing fires later", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    entry.close();
    let notified = 0;
    entry.subscribe(() => notified++);
    await world.settle();
    expect(await world.body(TODAY)).toBe("a");
    expect(draftOf(tab)).toBeUndefined();
    await world.wait(60_000);
    expect(world.requests).toHaveLength(0);
    expect(notified).toBe(0);
  });

  it("saves with keepalive, as the tab may close right after that", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    entry.close();
    expect(world.requests).toMatchObject([{ leaving: true, save: { body: "a" } }]);
  });

  it("keeps the draft if that save gets no answer", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world);
    entry.edit("a");
    entry.close();
    await world.drop();
    expect(draftOf(tab)).toMatchObject({ body: "a" });
    await world.wait(60_000);
    expect(world.requests).toHaveLength(0);
  });

  it("ignores a load that is answered afterwards", async () => {
    const world = createWorld();
    const entry = world.device().tab().open(TODAY);
    entry.close();
    await world.settle();
    expect(entry.state).toEqual({ kind: "loading", failed: false });
  });
});

describe("opening the same date again", () => {
  it("keeps an undo while the save of the undone text is on the way", async () => {
    const world = createWorld();
    const { tab, entry: before } = await openTab(world);
    before.edit("a");
    const entry = tab.open(TODAY);
    await world.deliver(1);
    await world.reply();
    entry.edit("ab");
    entry.leave();
    entry.edit("a");
    await world.deliver();
    await world.reply();
    expect(draftOf(tab)).toMatchObject({ body: "a" });
  });
});

describe("two tabs on one date", () => {
  it("keep the draft of the text typed last when the other one is confirmed", async () => {
    const world = createWorld();
    const { entry: first, device } = await openTab(world);
    const { entry: second } = await openTab(world, TODAY, device);
    first.edit("first");
    await world.wait(1000);
    second.edit("second");
    first.edit("first, more");
    second.edit("second, more");
    await world.settle();
    expect(device.drafts.read(TODAY)).toMatchObject({ body: "second, more" });
  });

  it("keep an undo of one whose save of the undone text is on the way when it crashes", async () => {
    const world = createWorld();
    const { entry: second, device } = await openTab(world);
    second.edit("a");
    const crashing = device.tab();
    const first = crashing.open(TODAY);
    await world.deliver();
    await world.reply();
    first.edit("ab");
    first.leave();
    first.edit("a");
    crashing.kill();
    await world.deliver();
    second.leave();
    await world.deliver(1);
    await world.reply();
    expect(second.state).toMatchObject({ kind: "open", body: "a" });
    expect(second.kept()).toBe(true);
    expect(device.drafts.read(TODAY)).toMatchObject({ body: "a" });
  });

  it("keep the undo of one that crashes when the other learns that its text was built on", async () => {
    const world = createWorld();
    const { tab, first, device } = await undoneInSecond(world);
    await world.settle();
    expect(first.state).toMatchObject({ kind: "open", body: "ab" });
    tab.kill();
    const { entry } = await openTab(world, TODAY, device);
    expect(entry.state).toMatchObject({ kind: "open", body: "a" });
  });

  it("ask about an undo that crashed if another device built on the undone text", async () => {
    const world = createWorld();
    const { tab, device } = await undoneInSecond(world);
    tab.kill();
    await world.writeElsewhere("ab, theirs");
    const { entry } = await openTab(world, TODAY, device);
    expect(entry.state).toMatchObject({ kind: "conflict", body: "a", serverBody: "ab, theirs" });
  });

  it("keep the draft of one when the other undoes its own typing", async () => {
    const world = createWorld();
    const { entry: first, device } = await openTab(world);
    const { entry: second } = await openTab(world, TODAY, device);
    first.edit("a");
    second.edit("unsaved");
    first.edit("");
    expect(device.drafts.read(TODAY)).toMatchObject({ body: "unsaved" });
  });
});

describe("failing storage", () => {
  it("does not stop saving, and tells that the text is only in the page", async () => {
    const world = createWorld();
    const { entry, device } = await openTab(world);
    device.broken = true;
    entry.edit("a");
    expect(entry.kept()).toBe(false);
    await pause(world);
    expect(await world.body(TODAY)).toBe("a");
    expect(entry.kept()).toBe(true);
  });

  it("does not bring back an older draft when newer text did not fit", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world);
    entry.edit("a");
    device.full = true;
    entry.edit("ab");
    entry.edit("");
    device.full = false;
    tab.kill();
    const { entry: reopened } = await openTab(world, TODAY, device);
    expect(reopened.state).toMatchObject({ body: "" });
    expect(world.writes).toEqual([]);
  });

  it("leaves the draft of another tab when newer text did not fit", async () => {
    const world = createWorld();
    const { entry, device } = await openTab(world);
    const { entry: other } = await openTab(world, TODAY, device);
    other.edit("other");
    device.full = true;
    entry.edit("a");
    expect(device.drafts.read(TODAY)).toMatchObject({ body: "other" });
  });

  it("does not drop a closed date's text when its save fails and only the page held it", async () => {
    const world = createWorld();
    const { entry, device } = await openTab(world);
    device.broken = true;
    entry.edit("a");
    entry.close();
    await world.drop();
    await world.wait(1000);
    await world.drop();
    await world.wait(2000);
    await world.settle();
    expect(await world.body(TODAY)).toBe("a");
    await world.wait(60_000);
    expect(world.requests).toHaveLength(0);
  });

  it("says that a draft is kept when it was stored", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    entry.edit("a");
    expect(entry.kept()).toBe(true);
  });

  it("says that a draft is not kept once another tab has removed it", async () => {
    const world = createWorld();
    const { entry, device } = await openTab(world);
    const { entry: other } = await openTab(world, TODAY, device);
    entry.edit("a");
    other.edit("b");
    other.edit("");
    expect(entry.kept()).toBe(false);
  });
});

describe("a subscriber", () => {
  it("is told of every change, with a new snapshot, until it leaves", async () => {
    const world = createWorld();
    const { entry } = await openTab(world);
    const seen: Array<unknown> = [];
    const stop = entry.subscribe(() => seen.push(entry.state));
    entry.edit("a");
    entry.edit("a");
    entry.edit("ab");
    stop();
    entry.edit("abc");
    expect(seen).toMatchObject([{ body: "a" }, { body: "ab" }]);
    expect(seen[0]).not.toBe(seen[1]);
  });
});
