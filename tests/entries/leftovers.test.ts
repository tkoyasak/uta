import { describe, expect, it } from "vite-plus/test";
import { lockName } from "../../src/web/entries/draft";
import { watchLeftovers } from "../../src/web/entries/leftovers";
import { EARLIER, TODAY, createWorld, openTab, pause } from "../support/world";
import type { World } from "../support/world";

/** A device with a draft for `date` that no tab holds. */
async function leftOver(world: World, body = "left over", date = EARLIER) {
  const { tab, entry, device } = await openTab(world, date);
  entry.edit(body);
  tab.kill();
  return device;
}

describe("a draft of a date that is not open", () => {
  it("is saved and removed", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    const tab = device.tab();
    tab.saveLeftovers();
    await world.settle();
    expect(await world.body(EARLIER)).toBe("left over");
    expect(device.drafts.dates()).toEqual([]);
    expect(tab.conflicts).toEqual([]);
  });

  it("stays and names its date if it is a conflict", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    await world.writeElsewhere("theirs", EARLIER);
    const tab = device.tab();
    tab.saveLeftovers();
    await world.settle();
    expect(tab.conflicts).toEqual([EARLIER]);
    expect(await world.body(EARLIER)).toBe("theirs");
    expect(device.drafts.read(EARLIER)).toMatchObject({ body: "left over" });
    tab.saveLeftovers();
    await world.settle();
    expect(tab.conflicts).toEqual([EARLIER]);
    expect(await world.body(EARLIER)).toBe("theirs");
  });

  it("is removed without a question if the server holds the same text", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    await world.writeElsewhere("left over", EARLIER);
    const tab = device.tab();
    tab.saveLeftovers();
    await world.settle();
    expect(tab.conflicts).toEqual([]);
    expect(device.drafts.dates()).toEqual([]);
  });

  it("is left to the editor that has the date open", async () => {
    const world = createWorld();
    const { entry, device } = await openTab(world, EARLIER);
    entry.edit("being typed");
    const other = device.tab();
    other.saveLeftovers();
    await world.flush();
    expect(world.requests).toHaveLength(0);
  });

  it("is saved once the editor that had it is gone", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world, EARLIER);
    entry.edit("being typed");
    const other = device.tab();
    other.saveLeftovers();
    await world.flush();
    tab.kill();
    await world.wait(8000);
    await world.settle();
    expect(await world.body(EARLIER)).toBe("being typed");
  });

  it("is not saved a second time while the editor's last save is on the way", async () => {
    const world = createWorld();
    const { tab, entry } = await openTab(world, EARLIER);
    entry.edit("a");
    tab.open(TODAY);
    await world.flush();
    tab.saveLeftovers();
    await world.flush();
    expect(world.requests.filter(({ save }) => save !== undefined)).toHaveLength(1);
  });

  it("is not a conflict with an editor that was closed while its save was on the way", async () => {
    const world = createWorld();
    const { tab, entry, device } = await openTab(world, EARLIER);
    entry.edit("a");
    tab.open(TODAY);
    await world.flush();
    device.tab().saveLeftovers();
    await world.flush();
    await world.deliver(0);
    await world.reply();
    const later = device.tab();
    const reopened = later.open(EARLIER);
    await world.flush();
    await world.deliver(world.requests.findIndex((request) => request.tab === later));
    await world.reply();
    await world.settle();
    reopened.edit("ab");
    await pause(world);
    expect(reopened.state).toMatchObject({ kind: "open" });
    expect(await world.body(EARLIER)).toBe("ab");
  });

  it("frees its date for an editor when its save gets no answer", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    device.tab().saveLeftovers();
    await world.flush();
    const entry = device.tab().open(EARLIER);
    await world.deliver(1);
    await world.reply();
    await world.wait(10_000);
    expect(entry.state).toMatchObject({ kind: "open", body: "left over" });
  });

  it("does not keep an editor waiting for a tab that never gives the date back", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    void device
      .tab()
      .deps.locks.request(
        lockName(EARLIER),
        { mode: "exclusive" },
        () => new Promise<never>(() => {}),
      );
    const entry = device.tab().open(EARLIER);
    await world.settle();
    await world.wait(3000);
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", body: "left over" });
  });

  it("is tried again, with the same version, until it works", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    const tab = device.tab();
    tab.saveLeftovers();
    await world.flush();
    const [first] = world.requests;
    await world.drop();
    await world.wait(1000);
    expect(world.requests[0]?.save?.version).toBe(first?.save?.version);
    await world.wait(10_000);
    await world.wait(8000);
    await world.settle();
    expect(await world.body(EARLIER)).toBe("left over");
  });

  it("is not a conflict after a save whose reply was lost", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    const first = device.tab();
    first.saveLeftovers();
    await world.flush();
    await world.deliver();
    first.kill();
    const tab = device.tab();
    tab.saveLeftovers();
    await world.settle();
    expect(tab.conflicts).toEqual([]);
    expect(device.drafts.dates()).toEqual([]);
  });

  it("is removed without a question if another device built on it after its reply was lost", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    const first = device.tab();
    first.saveLeftovers();
    await world.flush();
    await world.deliver();
    first.kill();
    await world.writeElsewhere("left over, and more", EARLIER);
    const tab = device.tab();
    tab.saveLeftovers();
    await world.settle();
    expect(tab.conflicts).toEqual([]);
    expect(device.drafts.dates()).toEqual([]);
    expect(await world.body(EARLIER)).toBe("left over, and more");
  });

  it("is saved by one of two tabs that look at the same time", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    device.tab().saveLeftovers();
    device.tab().saveLeftovers();
    await world.flush();
    expect(world.requests).toHaveLength(1);
  });

  it("keeps an editor that waits for it on the date whose lock it asked for", async () => {
    const world = createWorld();
    const device = await leftOver(world, "left over", TODAY);
    const entry = device.tab().open("today");
    await world.wait(10_000);
    device.tab().saveLeftovers();
    await world.flush();
    await world.deliver();
    await world.reply();
    world.today = "2026-01-03";
    await world.deliver();
    await world.reply();
    await world.settle();
    expect(entry.state).toMatchObject({ kind: "open", date: TODAY, body: "left over" });
  });

  it("does not keep the others from being saved when the browser refuses its lock", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    device.drafts.write(TODAY, { body: "other", replaces: [] });
    const { deps } = device.tab();
    let refuses = true;
    const reports: Array<Array<string>> = [];
    watchLeftovers(
      {
        ...deps,
        locks: {
          request: (name, ...rest) =>
            refuses && name === lockName(EARLIER)
              ? Promise.reject(new Error("SecurityError"))
              : deps.locks.request(name, ...rest),
        },
      },
      (conflicts) => reports.push(conflicts),
    )();
    await world.settle();
    expect(device.drafts.dates()).toEqual([EARLIER]);
    expect(reports).toEqual([[]]);
    refuses = false;
    await world.wait(1000);
    await world.settle();
    expect(await world.body(EARLIER)).toBe("left over");
    expect(device.drafts.dates()).toEqual([]);
  });

  it("is looked at again if the page asks while a pass is running", async () => {
    const world = createWorld();
    const device = await leftOver(world);
    const tab = device.tab();
    tab.saveLeftovers();
    await world.flush();
    device.drafts.write(TODAY, { body: "found later", replaces: [] });
    tab.saveLeftovers();
    await world.settle();
    expect(device.drafts.dates()).toEqual([]);
  });
});
