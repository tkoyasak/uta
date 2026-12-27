import * as fc from "fast-check";
import { expect } from "vite-plus/test";
import type { Entry } from "../../src/web/entries/entry";
import { isStoredAs } from "../../src/web/entries/saved";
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

/** The text that a device got from its user last, for one date, unless by an undo. */
interface LastText {
  text: string;
  /** How many writes the server had made then. */
  writes: number;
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
  | { do: "freeze"; slot: number }
  | { do: "thaw"; slot: number; timersFirst: boolean }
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
    { weight: 3, arbitrary: on("freeze") },
    { weight: 3, arbitrary: on("sweep") },
    { weight: 3, arbitrary: on("close", "crash", "quit", "reload") },
    {
      weight: 3,
      arbitrary: fc.record({
        do: fc.constant("thaw" as const),
        slot,
        timersFirst: fc.boolean(),
      }),
    },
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
  const edges: Array<Mark & { from: string; by: Entry }> = [];
  const givenUp: Array<Mark> = [];
  /** What an editor stopped showing without its user, who then typed on. */
  const replaced: Array<Session & { base: string | undefined }> = [];
  const lastTexts = new Map<Device, Map<string, LastText>>(
    devices.map((device) => [device, new Map<string, LastText>()]),
  );
  let clock = 0;
  let words = 0;

  const end = (slot: Slot) => {
    if (slot.session !== undefined) {
      slot.session.endedAt = ++clock;
      slot.session = undefined;
    }
  };

  function remember(session: Session, date: string, text: string) {
    lastTexts.get(session.device)?.set(date, { text, writes: world.writes.length });
  }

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
    if (session.typed !== undefined && session.typed.text !== state.body) {
      replaced.push({ ...session, endedAt: at, base: world.bases.get(session.entry) });
    }
    // Text that arrived from the server since the last typing is what this typing starts from.
    if (state.body !== session.after || !world.bases.has(session.entry)) {
      world.bases.set(session.entry, state.body);
    }
    edges.push({ date: state.date, from: state.body, text, at, by: session.entry });
    session.typed = { date: state.date, text, at };
    remember(session, state.date, text);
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
      edges.push({ date, from: serverBody, text: body, at, by: session.entry });
      givenUp.push({ date, text: serverBody, at });
      remember(session, date, body);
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

  async function comeForward(tab: Tab, timersFirst: boolean) {
    await world.thaw(tab, timersFirst);
    tab.entry?.comeBack();
    tab.saveLeftovers();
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
    if (step.do === "thaw") {
      return slot.tab?.frozen === true ? comeForward(slot.tab, step.timersFirst) : undefined;
    }
    if (slot.tab?.frozen === true && step.do !== "crash") {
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
            // An older save of this text can still arrive, followed by the undone one.
            lastTexts.get(session.device)?.delete(state.date);
          }
        }
        return;
      case "compose":
        return session?.entry.compose(step.active);
      case "leave":
        return session?.entry.leave();
      case "comeBack":
        return session?.entry.comeBack();
      case "freeze":
        session?.entry.leave();
        tab.frozen = true;
        return;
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

  /** No text that the user typed is gone without the user having replaced or given it up. */
  async function nothingIsLost() {
    const live = sessions.map((session) => ({ ...session, base: world.bases.get(session.entry) }));
    for (const session of [...live, ...replaced]) {
      const { typed, device } = session;
      if (typed === undefined) {
        continue;
      }
      const { date, text, at } = typed;
      const later = (mark: Mark) => mark.date === date && mark.at > at;
      const held =
        (await world.body(date)) === text ||
        devices.some((other) => other.drafts.read(date)?.body === text) ||
        slots.some(({ session: open }) => {
          const state = open?.entry.state;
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
            edge.date === date && edge.from === text && (edge.by !== session.entry || edge.at > at),
        ) ||
        givenUp.some((mark) => later(mark) && mark.text === text) ||
        // Undone back to what this editor last sent or received, and the server did store that:
        // nothing is unsaved here, whatever another tab has saved since.
        (session.base === text &&
          (text === "" ||
            world.writes.some((write) => write.date === date && write.to === text))) ||
        // Accepted (D5): of two tabs with one date, only the text typed last is sure to survive.
        sessions.some(
          (other) =>
            other.entry !== session.entry &&
            other.device === device &&
            other.typed?.date === date &&
            other.typed.at > at &&
            other.openedAt < (session.endedAt ?? Number.POSITIVE_INFINITY),
        );
      expect(held, `lost: ${JSON.stringify(text)} of ${date}`).toBe(true);
    }
  }

  let checked = 0;
  function onlyShownTextIsReplaced() {
    for (const { from, to, seen } of world.writes.slice(checked)) {
      expect(seen, `replaced unseen: ${from} -> ${to}`).toBe(true);
    }
    checked = world.writes.length;
  }

  const lookedAt = new Set<Array<string>>();
  /**
   * Text that arrived after the user typed it last is not in question, whatever was made of it. Not
   * checked with a date in two tabs, where one can ask about text that the other saves meanwhile.
   */
  function noConflictOverStoredText() {
    if (shape.shared) {
      return;
    }
    for (const { device, tab, session } of slots) {
      const state = session?.entry.state;
      const asked = state?.kind === "conflict" ? [state.date] : [];
      // A report stands until the next look, and an editor may have ended the conflict since.
      if (tab !== undefined && !lookedAt.has(tab.conflicts)) {
        lookedAt.add(tab.conflicts);
        const isOpen = (date: string) =>
          slots.some((other) => other.device === device && other.session?.date === date);
        asked.push(...tab.conflicts.filter((date) => !isOpen(date)));
      }
      for (const date of asked) {
        const last = lastTexts.get(device)?.get(date);
        const arrived =
          last !== undefined &&
          last.text === device.drafts.read(date)?.body &&
          world.writes
            .slice(last.writes)
            .some(
              (write) => write.date === date && write.device === device && write.to === last.text,
            );
        expect(arrived, `asked about text that had arrived: ${last?.text}`).toBe(false);
      }
    }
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
    onlyShownTextIsReplaced();
    noConflictOverStoredText();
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
  for (const { tab, session } of slots) {
    if (tab?.frozen === true) {
      await comeForward(tab, true);
    }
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
  // The answers changed the server, which each of the other tabs sees when it comes back.
  for (const { session } of slots) {
    if (session === undefined) {
      continue;
    }
    session.entry.comeBack();
    await world.settle();
    await check();
    const { state } = session.entry;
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
