import fc from "fast-check";
import { expect } from "vite-plus/test";
import { isStoredAs } from "../../src/entries/entry";
import type { Entry } from "../../src/entries/entry";
import { EARLIER, createWorld } from "./world";
import type { Device, Tab } from "./world";

/** One editor, from the opening of a date until the user leaves it or the tab is gone. */
interface Session {
  device: Device;
  entry: Entry;
  date: string;
  openedAt: number;
  endedAt?: number;
  /** The text that the user typed last here. */
  typed?: { date: string; text: string; at: number };
  /** The bodies that undo goes back to, and the body that this belongs to. */
  undo: Array<string>;
  after: string;
}

interface Slot {
  device: Device;
  tab: Tab | undefined;
  session: Session | undefined;
}

interface Mark {
  date: string;
  text: string;
  at: number;
}

type Step =
  | { do: "open"; slot: number; target: string; quick: boolean }
  | { do: "type"; slot: number; target: string; then: "go on" | "pause" | "leave" }
  | { do: "undo" | "leave" | "comeBack" | "sweep"; slot: number }
  | { do: "close" | "crash" | "quit" | "reload"; slot: number }
  | { do: "compose"; slot: number; active: boolean }
  | { do: "choose"; slot: number; keep: boolean }
  /** Everything arrives, except perhaps one reply, which stays on its way. */
  | { do: "catchUp"; holding: number | undefined }
  | { do: "deliver" | "reply" | "fail" | "drop" | "loseReply"; index: number }
  | { do: "wait"; ms: number };

export interface Shape {
  devices: number;
  tabsPerDevice: number;
  /** Lets two tabs of a device have the same date open. */
  shared: boolean;
}

export function steps({ devices, tabsPerDevice }: Shape): fc.Arbitrary<Array<Step>> {
  const slot = fc.nat(devices * tabsPerDevice - 1);
  const target = fc.constantFrom("today", EARLIER);
  const index = fc.nat(3);
  const on = <const Do extends string>(...names: Array<Do>) =>
    fc.record({ do: fc.constantFrom(...names), slot });
  const step: fc.Arbitrary<Step> = fc.oneof(
    {
      weight: 6,
      arbitrary: fc.record({
        do: fc.constant("open" as const),
        slot,
        target,
        quick: fc.boolean(),
      }),
    },
    {
      weight: 20,
      arbitrary: fc.record({
        do: fc.constant("type" as const),
        slot,
        target,
        then: fc.constantFrom("go on" as const, "pause" as const, "leave" as const),
      }),
    },
    { weight: 2, arbitrary: on("undo") },
    { weight: 3, arbitrary: on("leave", "comeBack") },
    { weight: 3, arbitrary: on("sweep") },
    { weight: 3, arbitrary: on("close", "crash", "quit", "reload") },
    {
      weight: 2,
      arbitrary: fc.record({ do: fc.constant("compose" as const), slot, active: fc.boolean() }),
    },
    {
      weight: 3,
      arbitrary: fc.record({ do: fc.constant("choose" as const), slot, keep: fc.boolean() }),
    },
    {
      weight: 16,
      arbitrary: fc.record({ do: fc.constantFrom("deliver" as const, "reply" as const), index }),
    },
    {
      weight: 6,
      arbitrary: fc.record({
        do: fc.constantFrom("fail" as const, "drop" as const, "loseReply" as const),
        index,
      }),
    },
    {
      weight: 6,
      arbitrary: fc.record({
        do: fc.constant("catchUp" as const),
        holding: fc.option(index, { nil: undefined }),
      }),
    },
    {
      weight: 8,
      arbitrary: fc.record({
        do: fc.constant("wait" as const),
        ms: fc.constantFrom(100, 1000, 2000, 10_000, 31_000),
      }),
    },
  );
  return fc.array(step, { minLength: 10, maxLength: 90, size: "max" });
}

export async function simulate(shape: Shape, script: Array<Step>) {
  const world = createWorld();
  const devices = Array.from({ length: shape.devices }, () => world.device());
  const slots: Array<Slot> = devices.flatMap((device) =>
    Array.from({ length: shape.tabsPerDevice }, () => ({
      device,
      tab: undefined,
      session: undefined,
    })),
  );
  const sessions: Array<Session> = [];
  /** `text` was made by the user on top of `from`, or chosen to replace it. */
  const edges: Array<Mark & { from: string; by: Session }> = [];
  const givenUp: Array<Mark> = [];
  let clock = 0;
  let words = 0;

  const end = (slot: Slot) => {
    if (slot.session !== undefined) {
      slot.session.endedAt = ++clock;
      slot.session = undefined;
    }
  };

  /** Delivers the load that `tab` waits for, ahead of everything else. */
  async function arrive(tab: Tab) {
    const request = world.requests.findIndex((other) => other.tab === tab && !other.save);
    if (request >= 0) {
      await world.deliver(request);
      const reply = world.replies.findIndex(
        (other) => other.request.tab === tab && !other.request.save,
      );
      await world.reply(reply);
    }
  }

  function open(slot: Slot, target: string) {
    const date = target === "today" ? world.today : target;
    const taken = slots.some(
      (other) => other !== slot && other.device === slot.device && other.session?.date === date,
    );
    if (!shape.shared && taken) {
      return;
    }
    end(slot);
    slot.tab ??= slot.device.tab();
    const entry = slot.tab.open(target);
    slot.session = { device: slot.device, entry, date, openedAt: ++clock, undo: [], after: "" };
    sessions.push(slot.session);
  }

  function edit(session: Session, text: string) {
    const { state } = session.entry;
    if (state.kind === "loading") {
      return;
    }
    const at = ++clock;
    // Text that arrived from the server since the last typing is what this typing starts from.
    if (state.body !== session.after || !world.bases.has(session.entry)) {
      world.bases.set(session.entry, state.body);
    }
    edges.push({ date: state.date, from: state.body, text, at, by: session });
    session.typed = { date: state.date, text, at };
    session.after = text;
    session.entry.edit(text);
  }

  function choose(session: Session, keep: boolean) {
    const { state } = session.entry;
    if (state.kind !== "conflict") {
      return;
    }
    const { date, body, serverBody } = state;
    const at = ++clock;
    session.undo = [];
    if (keep) {
      edges.push({ date, from: serverBody, text: body, at, by: session });
      givenUp.push({ date, text: serverBody, at });
      session.entry.replaceServer();
    } else {
      givenUp.push({ date, text: body, at });
      session.entry.loadServer();
      expect(session.device.drafts.read(date)?.body, "the dropped text is kept").not.toBe(body);
    }
  }

  /**
   * One answer is enough if the server has not moved since the question, even if the tab is gone
   * before the chosen text arrives. Otherwise the second one is.
   */
  async function resolve(slot: Slot, keep: boolean, crash: boolean) {
    const { session, tab } = slot;
    const state = session?.entry.state;
    if (session === undefined || state?.kind !== "conflict") {
      return;
    }
    const { date, body } = state;
    const server = await world.stored(date);
    // The one that raised the question is among those with the shown text.
    const shown = (world.refusals.get(session.entry) ?? []).filter(
      (refusal) => refusal.body === state.serverBody,
    );
    const unmoved =
      server.body === state.serverBody &&
      shown.every((refusal) => refusal.version === server.version) &&
      session.device.drafts.read(date)?.body === body;
    choose(session, keep);
    if (unmoved && crash && tab) {
      end(slot);
      tab.kill();
      slot.tab = undefined;
      open(slot, date);
    }
    await calm();
    await check();
    if (!unmoved && slot.session) {
      choose(slot.session, keep);
      await calm();
      await check();
    }
    expect(slot.session?.entry.state.kind).toBe("open");
  }

  async function apply(step: Step) {
    if (step.do === "wait") {
      return world.wait(step.ms);
    }
    if ("index" in step) {
      const length =
        step.do === "reply" || step.do === "loseReply" ? world.replies : world.requests;
      return world[step.do](step.index % Math.max(length.length, 1));
    }
    if (step.do === "catchUp") {
      const held = step.holding === undefined ? [] : world.replies.splice(step.holding, 1);
      await world.settle();
      world.replies.push(...held);
      return;
    }
    const conflicting = slots.filter(({ session }) => session?.entry.state.kind === "conflict");
    const slot =
      step.do === "choose" ? conflicting[step.slot % conflicting.length] : slots[step.slot];
    if (slot === undefined) {
      return;
    }
    if (step.do === "open" || (step.do === "type" && slot.session === undefined)) {
      open(slot, step.target);
      await world.flush();
      if (slot.tab && (step.do === "type" || step.quick)) {
        await arrive(slot.tab);
      }
      if (step.do === "open") {
        return;
      }
    }
    const { tab, session } = slot;
    if (tab === undefined) {
      return;
    }
    const state = session?.entry.state;
    switch (step.do) {
      case "type":
        if (session && state && state.kind !== "loading") {
          if (state.body !== session.after) {
            session.undo = [];
          }
          session.undo.push(state.body);
          edit(session, `${state.body}w${++words} `);
          if (step.then === "pause") {
            await world.wait(1000);
          } else if (step.then === "leave") {
            session.entry.leave();
          }
        }
        return;
      case "undo":
        if (session && state && state.kind !== "loading" && state.body === session.after) {
          const before = session.undo.pop();
          if (before !== undefined && before !== state.body) {
            edit(session, before);
          }
        }
        return;
      case "compose":
        return session?.entry.compose(step.active);
      case "leave":
        return session?.entry.leave();
      case "comeBack":
        return session?.entry.comeBack();
      case "sweep":
        return tab.saveLeftovers();
      case "choose":
        return session && choose(session, step.keep);
      case "close":
        end(slot);
        tab.entry?.close();
        tab.entry = undefined;
        return;
      case "quit":
        session?.entry.leave();
        end(slot);
        tab.kill();
        slot.tab = undefined;
        return;
      case "crash":
        end(slot);
        tab.kill();
        slot.tab = undefined;
        return;
      case "reload": {
        const date = state && state.kind !== "loading" ? state.date : "today";
        session?.entry.leave();
        end(slot);
        tab.kill();
        slot.tab = undefined;
        return open(slot, date);
      }
    }
  }

  function reaches(date: string, from: string, to: string) {
    const seen = new Set([from]);
    for (const text of seen) {
      for (const edge of edges) {
        if (edge.date === date && edge.from === text) {
          seen.add(edge.text);
        }
      }
    }
    return seen.has(to);
  }

  /** No text that the user typed is gone without the user having replaced or given it up. */
  async function nothingIsLost() {
    for (const session of sessions) {
      const { typed, device } = session;
      if (typed === undefined) {
        continue;
      }
      const { date, text, at } = typed;
      const later = (mark: Mark) => mark.date === date && mark.at > at;
      const held =
        (await world.body(date)) === text ||
        devices.some((other) => other.drafts.read(date)?.body === text) ||
        slots.some(({ session: live }) => {
          const state = live?.entry.state;
          return (
            state !== undefined &&
            state.kind !== "loading" &&
            state.date === date &&
            state.body === text
          );
        }) ||
        // Typed on top: later in the same editor, or at any time in another one.
        edges.some(
          (edge) =>
            edge.date === date && edge.from === text && (edge.by !== session || edge.at > at),
        ) ||
        givenUp.some((mark) => later(mark) && mark.text === text) ||
        // Undone back to what this editor last sent or received, and the server did store that:
        // nothing is unsaved here, whatever another tab has saved since.
        (world.bases.get(session.entry) === text &&
          (text === "" ||
            world.writes.some((write) => write.date === date && write.to === text))) ||
        // Accepted (D5): of two tabs with one date, only the text typed last is sure to survive.
        sessions.some(
          (other) =>
            other !== session &&
            other.device === device &&
            other.typed?.date === date &&
            other.typed.at > at &&
            other.openedAt < (session.endedAt ?? Number.POSITIVE_INFINITY),
        );
      expect(held, `lost: ${JSON.stringify(text)} of ${date}`).toBe(true);
    }
  }

  let checked = 0;
  async function onlyLoadedTextIsReplaced() {
    for (const { date, from, to } of world.writes.slice(checked)) {
      expect(reaches(date, from, to), `replaced unseen: ${from} -> ${to}`).toBe(true);
    }
    checked = world.writes.length;
  }

  function noConflictWithItself() {
    if (shape.devices > 1 || shape.shared) {
      return;
    }
    for (const { tab, session } of slots) {
      expect(session?.entry.state.kind).not.toBe("conflict");
      expect(tab?.conflicts ?? []).toEqual([]);
    }
  }

  async function check() {
    await world.flush();
    await nothingIsLost();
    await onlyLoadedTextIsReplaced();
    noConflictWithItself();
  }

  async function calm() {
    for (let round = 0; round < 3; round++) {
      await world.settle();
      await world.wait(10_000);
    }
    await world.settle();
  }

  for (const step of script) {
    await apply(step);
    await check();
  }

  // The network works again.
  for (const { session } of slots) {
    session?.entry.compose(false);
  }
  for (let round = 0; round < 2; round++) {
    for (const { tab, session } of slots) {
      session?.entry.comeBack();
      tab?.saveLeftovers();
    }
    await calm();
    await check();
  }
  for (const [index, slot] of slots.entries()) {
    await resolve(slot, index % 2 === 0, index < 2);
  }
  // The answers changed the server, which the other tabs see when they come back.
  for (const { session } of slots) {
    session?.entry.comeBack();
  }
  await calm();
  await check();
  for (const { session } of slots) {
    const state = session?.entry.state;
    if (state === undefined) {
      continue;
    }
    expect(state.kind).toBe("open");
    if (state.kind === "open") {
      expect(state.late).toBe(false);
      const server = await world.body(state.date);
      expect(isStoredAs(server, state.body), `${state.body} is not ${server}`).toBe(true);
    }
  }
  for (const slot of slots) {
    end(slot);
    slot.tab?.entry?.close();
  }
  await calm();
  for (const slot of slots) {
    slot.tab?.kill();
    slot.tab = undefined;
  }
  // The user opens every date that a device names, and answers.
  for (const [index, device] of devices.entries()) {
    const sweeper = device.tab();
    sweeper.saveLeftovers();
    await calm();
    expect(sweeper.conflicts).toEqual(device.drafts.dates());
    if (shape.devices === 1 && !shape.shared) {
      expect(sweeper.conflicts).toEqual([]);
    }
    for (const date of sweeper.conflicts) {
      const slot: Slot = { device, tab: undefined, session: undefined };
      open(slot, date);
      await calm();
      if (slot.session) {
        expect(slot.session.entry.state.kind).toBe("conflict");
        await resolve(slot, index % 2 === 0, true);
        end(slot);
      }
      slot.tab?.kill();
    }
    expect(device.drafts.dates()).toEqual([]);
    sweeper.kill();
  }
  await check();
}
