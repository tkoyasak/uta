import { beforeEach, describe, expect, it } from "vite-plus/test";
import { MAX_BODY_BYTES } from "../../../src/saving/text.server";
import { createWorld, EARLIER, ELSEWHERE, TODAY } from "./world";
import type { World } from "./world";

let world: World;
beforeEach(() => {
  world = createWorld();
});

async function open(options?: Parameters<World["open"]>[0]) {
  const tab = world.open(options);
  await world.settle();
  expect(tab.shown().state, "the date did not open").not.toBe("loading");
  return tab;
}

const pause = async () => {
  await world.wait(1000);
  await world.settle();
};

describe("saving", () => {
  it("starts one second after the last key, and the device keeps the text until it is through", async () => {
    const tab = await open();
    tab.type("a");
    expect(tab.machine.holds("a")).toBe(true);
    await world.wait(999);
    tab.type("ab");
    await world.wait(999);
    expect(world.requests).toEqual([]);
    await world.wait(1);
    expect(world.requests).toHaveLength(1);
    expect(tab.machine.holds("ab")).toBe(true);
    await world.settle();
    expect(await world.bodyOf()).toBe("ab");
    expect(tab.machine.items.size).toBe(0);
    expect(tab.shown()).toMatchObject({ state: "saved", text: "ab" });
  });

  it("goes on with what was typed while a save was on its way, also if that takes it back", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    tab.type("");
    await world.settle();
    expect(await world.bodyOf()).toBe("a");
    await pause();
    expect(await world.bodyOf()).toBe("");
    expect(tab.shown().state).toBe("saved");
    expect(tab.machine.items.size).toBe(0);
  });

  it("starts at once when the page is left, in a request that outlives the page", async () => {
    const tab = await open();
    tab.type("a");
    tab.leave();
    await world.rest();
    expect(world.requests).toMatchObject([{ isLeaving: true, text: { body: "a" } }]);
  });

  it("is tried again ever more slowly", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    for (const ms of [1000, 2000, 4000, 8000, 8000]) {
      expect(world.requests).toHaveLength(1);
      await world.drop();
      await world.wait(ms - 1);
      expect(world.requests).toEqual([]);
      await world.wait(1);
    }
    await world.settle();
    expect(await world.bodyOf()).toBe("a");
  });

  it("is tried again when no answer comes", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    expect(world.requests).toHaveLength(1);
    await world.wait(11_000);
    expect(world.requests).toHaveLength(2);
  });

  it("does not take its own text for a conflict when the reply was lost", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    await world.deliver();
    await world.loseReply();
    tab.type("ab");
    await pause();
    expect(await world.bodyOf()).toBe("ab");
    expect(tab.shown().state).toBe("saved");
  });

  it("is told to be late when it fails after 30 seconds, until it gets through", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(30_000);
    expect(tab.shown().isLate).toBe(false);
    await world.wait(10_000);
    expect(tab.shown().isLate).toBe(true);
    await world.settle();
    expect(tab.shown().isLate).toBe(false);
  });

  it("goes through with a text that was too long once it is shorter", async () => {
    const tab = await open();
    tab.type("a".repeat(MAX_BODY_BYTES + 1));
    for (let second = 0; second < 40; second++) {
      await pause();
    }
    expect(tab.shown().isLate).toBe(true);
    tab.type("a");
    await pause();
    expect(await world.bodyOf()).toBe("a");
    expect(tab.shown().isLate).toBe(false);
  });

  it("keeps white space in the editor, and stores it as empty", async () => {
    const tab = await open();
    tab.type(" \n");
    await pause();
    expect(tab.shown()).toMatchObject({ state: "saved", text: " \n" });
    expect(await world.bodyOf()).toBe("");
    tab.type(" \na");
    await pause();
    expect(await world.bodyOf()).toBe(" \na");
  });
});

describe("a conversion by an input method", () => {
  it("holds back the saving until it ends, but not the text on the device", async () => {
    const tab = await open();
    tab.setConverting(true);
    tab.type("か");
    expect(tab.machine.holds("か")).toBe(true);
    await world.wait(60_000);
    expect(world.requests).toEqual([]);
    tab.setConverting(false);
    await pause();
    expect(await world.bodyOf()).toBe("か");
  });

  it("holds back a text of the server until it ends", async () => {
    const tab = await open();
    await world.writeElsewhere("other");
    tab.setConverting(true);
    tab.comeBack();
    await world.settle();
    expect(tab.shown().text).toBe("");
    tab.setConverting(false);
    await pause();
    expect(tab.shown().text).toBe("other");
  });

  it("holds back an answer that was on its way when it began", async () => {
    const tab = await open();
    await world.writeElsewhere("other");
    tab.comeBack();
    tab.setConverting(true);
    await world.settle();
    expect(tab.shown().text).toBe("");
    tab.type("か");
    tab.setConverting(false);
    await pause();
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "か", other: "other" });
  });

  it("lets the text of the server through if it left nothing behind", async () => {
    const tab = await open();
    tab.setConverting(true);
    tab.type("か");
    await world.writeElsewhere("other");
    tab.type("");
    tab.setConverting(false);
    await pause();
    expect(tab.shown()).toMatchObject({ state: "saved", text: "other" });
    expect(await world.bodyOf()).toBe("other");
  });

  it("holds back a conflict until it ends", async () => {
    const tab = await open();
    await world.writeElsewhere("other");
    tab.type("a");
    await world.wait(1000);
    tab.setConverting(true);
    await world.settle();
    expect(tab.shown().state).toBe("unsaved");
    tab.setConverting(false);
    await pause();
    expect(tab.shown().state).toBe("conflict");
  });
});

describe("coming back to the page", () => {
  it("shows what the server has now, after as many tries as it takes", async () => {
    const tab = await open();
    await world.writeElsewhere("other");
    tab.comeBack();
    await world.rest();
    await world.drop();
    await pause();
    expect(tab.shown()).toMatchObject({ state: "saved", text: "other" });
  });

  it("does not put it over what was typed meanwhile", async () => {
    const tab = await open();
    await world.writeElsewhere("other");
    tab.comeBack();
    tab.type("a");
    await world.settle();
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "a", other: "other" });
  });

  it("shows what another tab typed, before the server answers", async () => {
    const tab = await open();
    const other = await open({ machine: tab.machine });
    other.type("a");
    tab.comeBack();
    expect(tab.shown()).toMatchObject({ state: "unsaved", text: "a" });
  });
});

describe("a date that opens", () => {
  it("waits for the server, which can have more than the device", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    await world.deliver();
    tab.kill();
    await world.writeElsewhere("a and more");
    const next = world.open({ machine: tab.machine });
    expect(next.shown().state).toBe("loading");
    await world.settle();
    expect(next.shown()).toMatchObject({ state: "saved", text: "a and more" });
    expect(tab.machine.items.size).toBe(0);
  });

  it("shows the text of the device if the server cannot be reached", async () => {
    const tab = await open();
    tab.type("a");
    tab.kill();
    const next = world.open({ machine: tab.machine });
    await world.rest();
    await world.drop();
    expect(next.shown()).toMatchObject({ state: "unsaved", text: "a" });
    next.type("ab");
    await pause();
    expect(await world.bodyOf()).toBe("ab");
  });

  it("goes on loading if there is no such text", async () => {
    const tab = world.open();
    await world.rest();
    await world.drop();
    expect(tab.shown().state).toBe("loading");
    await pause();
    expect(tab.shown().state).toBe("saved");
  });
});

async function inConflict() {
  const tab = await open();
  await world.writeElsewhere("other");
  tab.type("own");
  await pause();
  expect(tab.shown()).toMatchObject({ state: "conflict", text: "own", other: "other" });
  return tab;
}

describe("a conflict", () => {
  it("replaces nothing, and keeps on the device what is typed on, but does not send it", async () => {
    const tab = await inConflict();
    tab.type("own text");
    await world.wait(1000);
    expect(world.requests).toHaveLength(1);
    expect(world.requests[0]).not.toHaveProperty("text");
    await world.settle();
    expect(await world.bodyOf()).toBe("other");
    expect(tab.machine.holds("own text")).toBe(true);
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "own text", other: "other" });
  });

  it("does not end with an answer that is older than the last one", async () => {
    const tab = await open();
    tab.comeBack();
    await world.deliver();
    await world.writeElsewhere("other");
    tab.type("own");
    await world.wait(1000);
    await world.deliver();
    await world.reply(1);
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "own", other: "other" });
    await world.reply(0);
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "own", other: "other" });
  });

  it("ends with the own text on the server if the user keeps it", async () => {
    const tab = await inConflict();
    tab.keepOwn();
    await world.settle();
    expect(await world.bodyOf()).toBe("own");
    expect(tab.shown()).toMatchObject({ state: "saved", text: "own" });
    expect(tab.machine.items.size).toBe(0);
  });

  it("ends with the other text, and nothing on the device, if the user takes that", async () => {
    const tab = await inConflict();
    tab.takeOther();
    await world.settle();
    expect(tab.shown()).toMatchObject({ state: "saved", text: "other" });
    expect(await world.bodyOf()).toBe("other");
    expect(tab.machine.items.size).toBe(0);
  });

  it("does not come up again if the page ended before the kept text arrived", async () => {
    const tab = await inConflict();
    tab.keepOwn();
    await world.rest();
    await world.drop();
    tab.kill();
    const next = await open({ machine: tab.machine });
    expect(next.shown()).toMatchObject({ state: "saved", text: "own" });
    expect(await world.bodyOf()).toBe("own");
  });

  it("comes up again if the server changed once more before the choice", async () => {
    const tab = await inConflict();
    await world.writeElsewhere("third");
    tab.keepOwn();
    await world.settle();
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "own", other: "third" });
  });

  it("does not come up over a text that both have", async () => {
    const tab = await open();
    await world.writeElsewhere("same");
    tab.type("same");
    await pause();
    expect(tab.shown()).toMatchObject({ state: "saved", text: "same" });
  });

  it("does not come up over the text that this one was written on", async () => {
    await world.writeElsewhere("a");
    const tab = await open();
    await world.writeElsewhere("changed");
    await world.writeElsewhere("a");
    tab.type("ab");
    await pause();
    expect(await world.bodyOf()).toBe("ab");
    expect(tab.shown().state).toBe("saved");
  });

  it("does not come up after a reload if the page had taken over the other text before", async () => {
    const tab = await open();
    tab.type("a");
    await pause();
    await world.writeElsewhere("a and more");
    tab.type("ab");
    tab.type("a");
    await world.wait(1000);
    await world.deliver();
    await world.reply();
    expect(tab.shown()).toMatchObject({ state: "unsaved", text: "a and more" });
    await world.drop();
    tab.kill();
    const next = await open({ machine: tab.machine });
    expect(next.shown()).toMatchObject({ state: "saved", text: "a and more" });
  });

  it("comes up over a text that says the same as an older one, but is newer than that", async () => {
    await world.writeElsewhere("a");
    const tab = await open();
    await world.writeElsewhere("ab");
    const other = await open({ machine: tab.machine });
    other.type("a");
    other.kill();
    await world.writeElsewhere("ab and more");
    tab.comeBack();
    await world.settle();
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "a", other: "ab and more" });
  });
});

describe("the unsaved text of a page that ended", () => {
  it("is shown and saved without a question", async () => {
    const tab = await open();
    tab.type("a");
    tab.kill();
    const next = await open({ machine: tab.machine });
    expect(next.shown()).toMatchObject({ state: "saved", text: "a" });
    expect(await world.bodyOf()).toBe("a");
    expect(tab.machine.items.size).toBe(0);
  });

  it("is no conflict if its save arrives after the next page has gone on with it", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    tab.kill();
    const next = world.open({ machine: tab.machine });
    await world.rest();
    await world.deliver(1);
    await world.reply();
    next.type("ab");
    await pause();
    expect(next.shown()).toMatchObject({ state: "saved", text: "ab" });
    expect(await world.bodyOf()).toBe("ab");
  });

  it("is in conflict with what another device made of it if the user typed on", async () => {
    const tab = await open();
    tab.type("a");
    await world.wait(1000);
    await world.deliver();
    await world.loseReply();
    await world.writeElsewhere("a and more");
    tab.type("ab");
    await pause();
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "ab", other: "a and more" });
    expect(tab.machine.holds("ab")).toBe(true);
  });

  it("is saved over the same text if a save of another one may still arrive", async () => {
    const tab = await open();
    tab.type("a");
    await pause();
    tab.type("ab");
    tab.leave();
    tab.type("a");
    tab.kill();
    const next = world.open({ machine: tab.machine });
    await world.rest();
    await world.deliver(1);
    await world.reply();
    await world.settle();
    expect(await world.bodyOf()).toBe("a");
    expect(next.shown()).toMatchObject({ state: "saved", text: "a" });
  });
});

describe("going to another date", () => {
  it("sends what is not saved, also while another tab has the date open", async () => {
    const tab = await open();
    await open({ machine: tab.machine });
    tab.type("a");
    tab.go(ELSEWHERE);
    await world.settle();
    expect(await world.bodyOf()).toBe("a");
    expect(tab.machine.items.size).toBe(0);
  });

  it("gets the text through even if no answer comes at first, and says if it is late", async () => {
    const tab = await open();
    tab.type("a");
    tab.go(ELSEWHERE);
    await world.wait(60_000);
    expect(tab.shown()).toMatchObject({ state: "saved", isLate: true });
    await world.settle();
    expect(await world.bodyOf()).toBe("a");
    expect(tab.shown().isLate).toBe(false);
  });

  it("does not bring back an older text when the date opens again before it is saved", async () => {
    const tab = await open();
    tab.type("a");
    tab.go(ELSEWHERE);
    tab.go(EARLIER);
    tab.go(TODAY);
    await world.settle();
    expect(tab.shown().text).toBe("a");
    tab.type("ab");
    tab.leave();
    await world.settle();
    expect(await world.bodyOf()).toBe("ab");
    expect(tab.machine.items.size).toBe(0);
  });
});

// One tab has sent "a", which has arrived. The other has taken back what it added, and is about to end.
async function takenBack() {
  const first = await open();
  first.type("a");
  await world.wait(1000);
  await world.deliver();
  const second = world.open({ machine: first.machine });
  await world.rest();
  await world.deliver();
  await world.reply(1);
  expect(second.shown().text).toBe("a");
  second.type("ab");
  second.leave();
  second.type("a");
  await world.rest();
  return { first, second };
}

describe("of two tabs with the same date", () => {
  it("one keeps what it took back when the other learns that the older text arrived", async () => {
    const { first, second } = await takenBack();
    second.kill();
    await world.settle();
    await open({ machine: first.machine });
    expect(await world.bodyOf()).toBe("a");
  });

  it("one keeps it too if the text in between was confirmed before", async () => {
    const { first, second } = await takenBack();
    first.isFrozen = true;
    await world.settle();
    second.kill();
    await world.thaw(first);
    await open({ machine: first.machine });
    expect(await world.bodyOf()).toBe("a");
  });

  it("both texts are asked about when both end, with the last one as the own one", async () => {
    const first = await open();
    const second = await open({ machine: first.machine });
    first.type("one");
    await world.wait(1);
    second.type("two");
    first.kill();
    second.kill();
    const next = await open({ machine: first.machine });
    expect(next.shown()).toMatchObject({ state: "conflict", text: "two", other: "one" });
  });

  it("both texts are asked about while the date stays open", async () => {
    const first = await open();
    const second = await open({ machine: first.machine });
    first.type("one");
    first.kill();
    second.type("two");
    await pause();
    expect(second.shown()).toMatchObject({ state: "conflict", text: "two", other: "one" });
    second.keepOwn();
    await world.settle();
    expect(second.shown()).toMatchObject({ state: "saved", text: "two" });
    expect(first.machine.items.size).toBe(0);
  });

  it("the newest text of the other is asked about, not the one that it has saved", async () => {
    const first = await open();
    const second = await open({ machine: first.machine });
    first.type("one");
    await world.wait(1);
    second.type("two");
    await pause();
    first.type("one and more");
    first.kill();
    second.comeBack();
    await world.settle();
    expect(await world.bodyOf()).toBe("one");
    expect(second.shown()).toMatchObject({ state: "conflict", text: "two", other: "one and more" });
    second.takeOther();
    await world.settle();
    expect(second.shown()).toMatchObject({ state: "saved", text: "one and more" });
  });

  it("a choice does not ask again about what the other took back to the same text", async () => {
    const first = await inConflict();
    const second = await open({ machine: first.machine });
    expect(second.shown().state).toBe("conflict");
    second.keepOwn();
    await world.settle();
    second.type("own b");
    second.leave();
    await world.rest();
    await world.deliver();
    second.type("own");
    second.kill();
    first.keepOwn();
    first.kill();
    const next = await open({ machine: first.machine });
    await pause();
    expect(next.shown()).toMatchObject({ state: "saved", text: "own" });
    expect(await world.bodyOf()).toBe("own");
  });

  it("the text of one is not in conflict with what the other sent of it", async () => {
    const first = await open({ date: EARLIER });
    first.type("a");
    await open({ machine: first.machine });
    first.type("ab");
    await pause();
    expect(first.shown()).toMatchObject({ state: "saved", text: "ab" });
    expect(await world.bodyOf(EARLIER)).toBe("ab");
  });
});

describe("a storage that refuses", () => {
  it("does not stop the saving, and the page must not end until it is done", async () => {
    const tab = await open();
    tab.machine.failing = "always";
    tab.type("a");
    expect(tab.mayEnd()).toBe(false);
    await pause();
    expect(await world.bodyOf()).toBe("a");
    expect(tab.mayEnd()).toBe(true);
  });

  it("does not let an older text pass for the newest one", async () => {
    const tab = await open();
    tab.type("a");
    tab.machine.failing = "when full";
    tab.type("ab");
    tab.leave();
    await world.rest();
    await world.deliver();
    tab.kill();
    tab.machine.failing = "never";
    const next = await open({ machine: tab.machine });
    expect(next.shown()).toMatchObject({ state: "saved", text: "ab" });
    expect(await world.bodyOf()).toBe("ab");
  });

  it("keeps the older text on the device if it has no room for the newer one", async () => {
    const tab = await open();
    tab.type("a");
    tab.machine.failing = "when full";
    tab.type("ab");
    tab.kill();
    const next = await open({ machine: tab.machine });
    expect(next.shown().text).toBe("a");
  });

  it("does not lose the text of a closed date while the page lives", async () => {
    const tab = await open({ date: EARLIER });
    tab.machine.failing = "when full";
    tab.type("a");
    tab.go(ELSEWHERE);
    await world.rest();
    await world.drop();
    expect(tab.mayEnd()).toBe(false);
    await pause();
    expect(await world.bodyOf(EARLIER)).toBe("a");
    expect(tab.mayEnd()).toBe(true);
  });

  it("leaves alone what the app cannot read", async () => {
    const machine = world.machine();
    machine.items.set("uta:draft:1", JSON.stringify({ body: "of a later app" }));
    machine.items.set("uta:draft:2", "{");
    const tab = await open({ machine });
    tab.type("a");
    await pause();
    expect(tab.shown().state).toBe("saved");
    expect([...machine.items.keys()]).toEqual(["uta:draft:1", "uta:draft:2"]);
  });
});

async function leaveBehind(text: string) {
  const tab = await open({ date: EARLIER });
  tab.type(text);
  tab.kill();
  return tab.machine;
}

describe("the unsaved text of a date that is not open", () => {
  it("is saved and removed when another date opens", async () => {
    const machine = await leaveBehind("a");
    await open({ machine });
    expect(await world.bodyOf(EARLIER)).toBe("a");
    expect(machine.items.size).toBe(0);
  });

  it("is not asked for again once it is saved", async () => {
    const tab = await open({ date: ELSEWHERE, machine: await leaveBehind("a") });
    tab.comeBack();
    await world.rest();
    expect(world.requests).toEqual([]);
  });

  it("is named if it is in conflict, and asked about once it opens", async () => {
    const machine = await leaveBehind("own");
    await world.writeElsewhere("other", EARLIER);
    const tab = await open({ machine });
    expect(tab.conflicts()).toEqual([EARLIER]);
    tab.go(EARLIER);
    await world.settle();
    expect(tab.shown()).toMatchObject({ state: "conflict", text: "own", other: "other" });
    expect(tab.conflicts()).toEqual([]);
    tab.takeOther();
    tab.go(ELSEWHERE);
    await world.settle();
    expect(tab.conflicts()).toEqual([]);
  });

  it("is removed if the server has the same text", async () => {
    const machine = await leaveBehind("same");
    await world.writeElsewhere("same", EARLIER);
    const tab = await open({ machine });
    expect(machine.items.size).toBe(0);
    expect(tab.conflicts()).toEqual([]);
  });

  it("is removed if the server has what another device made of it", async () => {
    const machine = await leaveBehind("a");
    const sender = world.open({ date: ELSEWHERE, machine });
    await world.rest();
    await world.deliver();
    sender.kill();
    await world.writeElsewhere("a and more", EARLIER);
    const tab = await open({ machine });
    expect(machine.items.size).toBe(0);
    expect(tab.conflicts()).toEqual([]);
    expect(await world.bodyOf(EARLIER)).toBe("a and more");
  });

  it("is sent again until it is through, without a conflict with itself", async () => {
    const machine = await leaveBehind("a");
    const tab = await open({ date: ELSEWHERE, machine });
    tab.comeBack();
    await world.rest();
    for (let round = 0; round < 3; round++) {
      while (world.requests.length > 0) {
        await world.deliver();
      }
      while (world.replies.length > 0) {
        await world.loseReply();
      }
      await world.wait(8000);
    }
    await world.settle();
    expect(await world.bodyOf(EARLIER)).toBe("a");
    expect(machine.items.size).toBe(0);
    expect(tab.conflicts()).toEqual([]);
  });

  it("is no conflict when two tabs send it", async () => {
    const machine = await leaveBehind("a");
    const tabs = [world.open({ machine }), world.open({ machine })];
    await world.settle();
    expect(await world.bodyOf(EARLIER)).toBe("a");
    expect(tabs.flatMap((tab) => tab.conflicts())).toEqual([]);
    expect(machine.items.size).toBe(0);
  });

  it("shows in a tab that opens the date while another one sends it", async () => {
    const machine = await leaveBehind("a");
    world.open({ date: ELSEWHERE, machine });
    const tab = world.open({ date: EARLIER, machine });
    await world.rest();
    await world.deliver(1);
    await world.reply();
    expect(tab.shown().text).toBe("a");
    await world.settle();
    expect(tab.shown()).toMatchObject({ state: "saved", text: "a" });
  });
});
