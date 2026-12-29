import { beforeEach, describe, expect, it } from "vite-plus/test";
import { MAX_BODY_BYTES } from "../../src/diary/diary.server";
import { EARLIER, TODAY, createWorld, openWriter } from "../support/world";
import type { World } from "../support/world";

let world: World;
beforeEach(() => {
  world = createWorld();
});

const bodyOf = async (date = TODAY) => (await world.stored(date)).body;
const pause = async () => {
  await world.wait(1000);
  await world.settle();
};

describe("saving", () => {
  it("starts one second after the last key, and keeps a draft until the server has the text", async () => {
    const { writer, machine } = await openWriter(world);
    writer.type("a");
    await world.wait(999);
    writer.type("ab");
    await world.wait(999);
    expect(world.requests).toEqual([]);
    await world.wait(1);
    expect(world.requests).toHaveLength(1);
    expect(machine.drafts.read(TODAY)?.body).toBe("ab");
    await world.settle();
    expect(await bodyOf()).toBe("ab");
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("sends nothing for a text that was taken back before", async () => {
    const { writer, machine } = await openWriter(world);
    writer.type("a");
    writer.type("");
    await world.wait(60_000);
    expect(world.requests).toEqual([]);
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("goes on with what was typed while a save was on its way, also if that takes it back", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    writer.type("");
    await world.settle();
    expect(await bodyOf()).toBe("a");
    await pause();
    expect(await bodyOf()).toBe("");
    expect(writer.view().writing.kind).toBe("saved");
  });

  it("starts at once when the page is left", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    writer.leave();
    expect(world.requests).toHaveLength(1);
  });

  it("is tried again ever more slowly, under the same version", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    const versions = new Set<string | undefined>();
    for (const ms of [1000, 2000, 4000, 8000, 8000]) {
      versions.add(world.requests[0]?.save?.version);
      await world.drop();
      await world.wait(ms - 1);
      expect(world.requests).toEqual([]);
      await world.wait(1);
      expect(world.requests).toHaveLength(1);
    }
    expect(versions.size).toBe(1);
  });

  it("is tried again when no answer comes", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    await world.wait(10_000);
    expect(world.requests).toHaveLength(2);
  });

  it("does not take its own text for a conflict when the reply was lost", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    await world.deliver();
    await world.loseReply();
    writer.type("ab");
    await pause();
    expect(await bodyOf()).toBe("ab");
    expect(writer.view().writing.kind).toBe("saved");
  });

  it("tells after 30 seconds that it does not get through, until it does", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    await world.wait(30_999);
    expect(writer.view().late).toBe(false);
    await world.wait(1);
    expect(writer.view().late).toBe(true);
    await world.settle();
    expect(writer.view().late).toBe(false);
  });

  it("goes through with a text that was too long once it is shorter", async () => {
    const { writer } = await openWriter(world);
    writer.type("a".repeat(MAX_BODY_BYTES + 1));
    for (let second = 0; second < 40; second++) {
      await pause();
    }
    expect(writer.view()).toMatchObject({ late: true });
    writer.type("a");
    await world.wait(8000);
    await world.settle();
    expect(await bodyOf()).toBe("a");
    expect(writer.view().late).toBe(false);
  });
});

describe("a conversion by an input method", () => {
  it("holds back the saving until it ends", async () => {
    const { writer } = await openWriter(world);
    writer.setConverting(true);
    writer.type("か");
    await world.wait(60_000);
    expect(world.requests).toEqual([]);
    writer.setConverting(false);
    await pause();
    expect(await bodyOf()).toBe("か");
  });

  it("holds back a text of the server until it ends", async () => {
    const { writer } = await openWriter(world);
    await world.writeElsewhere("other");
    writer.setConverting(true);
    writer.comeBack();
    await world.settle();
    expect(writer.view().writing.text).toBe("");
    writer.setConverting(false);
    expect(writer.view().writing.text).toBe("other");
  });

  it("keeps a text of the server away for good if it typed something", async () => {
    const { writer } = await openWriter(world);
    await world.writeElsewhere("other");
    writer.setConverting(true);
    writer.comeBack();
    await world.settle();
    writer.type("か");
    writer.setConverting(false);
    expect(writer.view().writing).toMatchObject({ kind: "unsaved", text: "か" });
  });

  it("holds back a conflict until it ends", async () => {
    const { writer } = await openWriter(world);
    await world.writeElsewhere("other");
    writer.type("a");
    await world.wait(1000);
    writer.setConverting(true);
    await world.settle();
    expect(writer.view().writing.kind).toBe("saving");
    writer.setConverting(false);
    expect(writer.view().writing.kind).toBe("conflict");
  });
});

describe("coming back to the page", () => {
  it("shows what the server has now, after as many tries as it takes", async () => {
    const { writer } = await openWriter(world);
    const shown: Array<string> = [];
    writer.subscribe({ replaced: (text) => shown.push(text) });
    await world.writeElsewhere("other");
    writer.comeBack();
    await world.drop();
    await pause();
    expect(shown).toEqual(["other"]);
    expect(writer.view().writing).toMatchObject({ kind: "saved", text: "other" });
  });

  it("does not put it over what was typed meanwhile", async () => {
    const { writer } = await openWriter(world);
    await world.writeElsewhere("other");
    writer.comeBack();
    writer.type("a");
    await world.settle();
    expect(writer.view().writing).toMatchObject({ text: "a" });
  });

  it("shows it once what was not saved is through", async () => {
    const { writer } = await openWriter(world);
    writer.type("a");
    writer.comeBack();
    await world.deliver();
    await world.writeElsewhere("a and more");
    await world.settle();
    expect(writer.view().writing).toMatchObject({ kind: "saved", text: "a and more" });
  });
});

async function inConflict() {
  const opened = await openWriter(world);
  await world.writeElsewhere("other");
  opened.writer.type("own");
  await pause();
  return opened;
}

describe("a conflict", () => {
  it("shows both texts, keeps the draft and stops the saving", async () => {
    const { writer, machine } = await inConflict();
    expect(writer.view().writing).toMatchObject({
      kind: "conflict",
      text: "own",
      theirs: { body: "other" },
    });
    writer.type("own text");
    await world.wait(60_000);
    expect(world.requests).toEqual([]);
    expect(machine.drafts.read(TODAY)?.body).toBe("own text");
  });

  it("ends with the own text on the server if the user keeps it", async () => {
    const { writer } = await inConflict();
    writer.keepOwn();
    await world.settle();
    expect(await bodyOf()).toBe("own");
    expect(writer.view().writing.kind).toBe("saved");
  });

  it("does not come up again if the page ended before the kept text arrived", async () => {
    const { writer, tab, machine } = await inConflict();
    writer.keepOwn();
    await world.drop();
    tab.kill();
    const next = await openWriter(world, { machine });
    expect(next.writer.view().writing).toMatchObject({ kind: "saved", text: "own" });
    expect(await bodyOf()).toBe("own");
  });

  it("comes up again if the server changed once more before the choice", async () => {
    const { writer } = await inConflict();
    await world.writeElsewhere("third");
    writer.keepOwn();
    await world.settle();
    expect(writer.view().writing).toMatchObject({ kind: "conflict", theirs: { body: "third" } });
  });

  it("ends with the other text, and without a draft, if the user takes that", async () => {
    const { writer, machine } = await inConflict();
    writer.takeTheirs();
    expect(writer.view().writing).toMatchObject({ kind: "saved", text: "other" });
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("does not come up over a text that both have", async () => {
    const { writer } = await openWriter(world);
    await world.writeElsewhere("same");
    writer.type("same");
    await pause();
    expect(writer.view().writing).toMatchObject({ kind: "saved", text: "same" });
  });

  it("does not come up over the text that this one was written on", async () => {
    await world.writeElsewhere("a");
    const { writer } = await openWriter(world);
    await world.writeElsewhere("changed");
    await world.writeElsewhere("a");
    writer.type("ab");
    await pause();
    await pause();
    expect(await bodyOf()).toBe("ab");
  });
});

describe("the draft of a page that ended", () => {
  it("is shown and saved without a question", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    tab.kill();
    const next = await openWriter(world, { machine });
    expect(next.writer.view().writing).toMatchObject({ kind: "saved", text: "a" });
    expect(await bodyOf()).toBe("a");
  });

  it("is no conflict if its save arrived, or arrives later", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    tab.kill();
    const next = world.tab(machine);
    next.open(TODAY);
    await world.flush();
    // The load overtakes the save.
    await world.deliver(1);
    await world.reply();
    next.writer?.type("ab");
    await world.settle();
    await pause();
    expect(next.writer?.view().writing).toMatchObject({ kind: "saved", text: "ab" });
  });

  it("gives way to what another device made of it", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    await world.deliver();
    tab.kill();
    await world.writeElsewhere("a and more");
    const next = await openWriter(world, { machine });
    expect(next.writer.view().writing).toMatchObject({ kind: "saved", text: "a and more" });
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("is in conflict with what another device made of it if the user typed on", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    await world.wait(1000);
    await world.deliver();
    tab.kill();
    await world.writeElsewhere("a and more");
    const next = world.tab(machine);
    next.open(TODAY);
    await world.flush();
    await world.deliver();
    await world.reply(1);
    next.writer?.type("ab");
    await world.settle();
    expect(next.writer?.view().writing).toMatchObject({ kind: "conflict", text: "ab" });
  });

  it("is saved over the same text if a save of another one may still arrive", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    await pause();
    writer.type("ab");
    writer.leave();
    writer.type("a");
    tab.kill();
    const next = world.tab(machine);
    next.open(TODAY);
    await world.flush();
    // The load overtakes the save of "ab".
    await world.deliver(1);
    await world.reply();
    await world.settle();
    await pause();
    expect(await bodyOf()).toBe("a");
    expect(next.writer?.view().writing).toMatchObject({ kind: "saved", text: "a" });
  });

  it("is loaded again if it was saved while the answer was on its way", async () => {
    const { writer, machine } = await openWriter(world);
    writer.type("a");
    const other = world.tab(machine);
    other.open(TODAY);
    await world.flush();
    await world.deliver();
    await world.wait(1000);
    await world.deliver();
    await world.reply(1);
    expect(machine.drafts.dates()).toEqual([]);
    await world.settle();
    expect(other.writer?.view().writing).toMatchObject({ kind: "saved", text: "a" });
  });
});

describe("closing an entry", () => {
  it("sends what is not saved, also while another tab has the date open", async () => {
    const { writer, tab, machine } = await openWriter(world);
    await openWriter(world, { machine });
    writer.type("a");
    tab.close();
    await world.settle();
    expect(await bodyOf()).toBe("a");
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("does not bring back a draft that is gone when that save is refused late", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    tab.open(TODAY);
    await world.flush();
    await world.deliver(1);
    await world.reply();
    tab.writer?.type("ab");
    tab.writer?.leave();
    // The second save overtakes the first.
    await world.deliver(world.requests.length - 1);
    await world.settle();
    expect(await bodyOf()).toBe("ab");
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("leaves the date to the other tabs even if no answer comes", async () => {
    const { writer, tab } = await openWriter(world);
    writer.type("a");
    tab.close();
    await world.wait(60_000);
    // Not after the first save has failed: that is an answer too.
    await world.deliver(1);
    expect(await bodyOf()).toBe("a");
  });
});

// One has sent "a", which has arrived. The other has taken it back, and is about to end.
async function takenBack() {
  const first = await openWriter(world);
  first.writer.type("a");
  await world.wait(1000);
  const second = world.tab(first.machine);
  second.open(TODAY);
  await world.flush();
  await world.deliver();
  await world.deliver(world.requests.findIndex(({ save }) => save === undefined));
  await world.reply(world.replies.findIndex(({ request }) => request.save === undefined));
  second.writer?.type("ab");
  second.writer?.leave();
  second.writer?.type("a");
  return { ...first, second };
}

describe("of two tabs with the same date", () => {
  it("one keeps what it took back when the other learns that the older text arrived", async () => {
    const { second, machine } = await takenBack();
    second.kill();
    await world.settle();
    expect(await bodyOf()).toBe("ab");
    expect(machine.drafts.read(TODAY)?.body).toBe("a");
  });

  it("one keeps it too if the text in between was confirmed before", async () => {
    const { tab, second, machine } = await takenBack();
    tab.isFrozen = true;
    await world.settle();
    second.kill();
    await world.thaw(tab);
    expect(await bodyOf()).toBe("ab");
    expect(machine.drafts.read(TODAY)?.body).toBe("a");
  });

  it("one keeps it too when the other sends the older text again", async () => {
    const { second, machine } = await takenBack();
    second.kill();
    await world.loseReply();
    await world.wait(1000);
    await world.settle();
    expect(machine.drafts.read(TODAY)?.body).toBe("a");
  });

  it("the draft is the text typed last", async () => {
    const { writer, machine } = await openWriter(world);
    const other = await openWriter(world, { machine });
    writer.type("first");
    other.writer.type("last");
    await world.wait(999);
    writer.type("");
    expect(machine.drafts.read(TODAY)?.body).toBe("last");
  });

  it("the draft is the text chosen in a conflict, if the other was typed before that", async () => {
    const { writer, machine } = await openWriter(world);
    const other = await openWriter(world, { machine });
    writer.type("a");
    await pause();
    other.writer.type("own");
    await pause();
    writer.type("ab");
    writer.leave();
    other.writer.keepOwn();
    other.tab.close();
    await world.settle();
    expect(await bodyOf()).toBe("ab");
    expect(machine.drafts.read(TODAY)?.body).toBe("own");
  });

  it("a choice does not ask again about what the other took back to the same text", async () => {
    const { writer, tab, machine } = await inConflict();
    const other = await openWriter(world, { machine });
    other.writer.keepOwn();
    await world.settle();
    other.writer.type("own b");
    other.writer.leave();
    await world.deliver();
    other.writer.type("own");
    other.tab.kill();
    writer.keepOwn();
    tab.kill();
    const next = await openWriter(world, { machine });
    expect(next.writer.view().writing).toMatchObject({ kind: "saved", text: "own" });
    expect(await bodyOf()).toBe("own");
  });
});

describe("a storage that refuses", () => {
  it("does not stop the saving, and the text is told to be only in the page", async () => {
    const { writer, machine } = await openWriter(world);
    machine.failing = "always";
    writer.type("a");
    expect(writer.isKept()).toBe(false);
    await pause();
    expect(await bodyOf()).toBe("a");
    expect(writer.isKept()).toBe(true);
  });

  it("does not let an older draft pass for the newest text", async () => {
    const { writer, tab, machine } = await openWriter(world);
    writer.type("a");
    machine.failing = "when full";
    writer.type("ab");
    tab.kill();
    machine.failing = "never";
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("does not lose the text of a closed date while the page lives", async () => {
    const { writer, tab, machine } = await openWriter(world, { date: EARLIER });
    machine.failing = "when full";
    writer.type("a");
    tab.open(TODAY);
    await world.drop(world.requests.findIndex(({ save }) => save !== undefined));
    await world.settle();
    await pause();
    expect(await bodyOf(EARLIER)).toBe("a");
  });
});
