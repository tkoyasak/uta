import { beforeEach, describe, expect, it } from "vite-plus/test";
import { EARLIER, TODAY, createWorld, openWriter } from "../support/world";
import type { World } from "../support/world";

let world: World;
beforeEach(() => {
  world = createWorld();
});

const bodyOf = async (date: string) => (await world.stored(date)).body;

// The page ended before it could send the text.
async function leaveDraft(text: string, date = EARLIER) {
  const { writer, tab, machine } = await openWriter(world, { date });
  writer.type(text);
  tab.kill();
  return machine;
}

describe("the draft of a date that is not open", () => {
  it("is saved and removed when another date opens", async () => {
    const machine = await leaveDraft("a");
    await openWriter(world, { machine });
    expect(await bodyOf(EARLIER)).toBe("a");
    expect(machine.drafts.dates()).toEqual([]);
  });

  it("stays and is named if it is in conflict", async () => {
    const machine = await leaveDraft("own");
    await world.writeElsewhere("other", EARLIER);
    const { tab } = await openWriter(world, { machine });
    expect(tab.conflicts).toEqual([EARLIER]);
    expect(machine.drafts.read(EARLIER)?.body).toBe("own");
    tab.open(EARLIER);
    await world.settle();
    expect(tab.writer?.view().writing.kind).toBe("conflict");
  });

  it("is removed if the server has the same text, or what another device made of it", async () => {
    const machine = await leaveDraft("same");
    await world.writeElsewhere("same", EARLIER);
    const { tab, writer } = await openWriter(world, { machine });
    expect(machine.drafts.dates()).toEqual([]);
    writer.type("a");
    await world.wait(1000);
    await world.deliver();
    tab.kill();
    await world.writeElsewhere("a and more", TODAY);
    const next = await openWriter(world, { machine, date: EARLIER });
    expect(machine.drafts.dates()).toEqual([]);
    expect(next.tab.conflicts).toEqual([]);
  });

  it("is left to the tab that has the date open", async () => {
    const { writer, machine } = await openWriter(world, { date: EARLIER });
    writer.type("a");
    await openWriter(world, { machine });
    expect(await bodyOf(EARLIER)).toBe("");
    expect(machine.drafts.dates()).toEqual([EARLIER]);
  });

  it("is sent again until it is through, under the same version", async () => {
    const machine = await leaveDraft("a");
    const tab = world.tab(machine);
    tab.sendLeftovers();
    await world.flush();
    const version = world.requests[0]?.save?.version;
    await world.deliver();
    await world.loseReply();
    await world.wait(1000);
    expect(world.requests[0]?.save?.version).toBe(version);
    await world.settle();
    expect(machine.drafts.dates()).toEqual([]);
    expect(tab.conflicts).toEqual([]);
  });

  it("is sent again when no answer comes", async () => {
    const machine = await leaveDraft("a");
    world.tab(machine).sendLeftovers();
    await world.wait(60_000);
    await world.deliver(1);
    expect(await bodyOf(EARLIER)).toBe("a");
  });

  it("is sent by one of two tabs, not by both", async () => {
    const machine = await leaveDraft("a");
    world.tab(machine).sendLeftovers();
    world.tab(machine).sendLeftovers();
    await world.flush();
    expect(world.requests).toHaveLength(1);
  });

  it("is waited for by a tab that opens the date", async () => {
    const machine = await leaveDraft("a");
    const tab = world.tab(machine);
    tab.sendLeftovers();
    await world.flush();
    const other = world.tab(machine);
    other.open(EARLIER);
    await world.flush();
    await world.deliver(1);
    await world.reply();
    expect(other.writer).toBeUndefined();
    await world.settle();
    expect(other.writer?.view().writing).toMatchObject({ kind: "saved", text: "a" });
  });
});
