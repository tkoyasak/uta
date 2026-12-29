import * as fc from "fast-check";
import { expect } from "vite-plus/test";
import { isSameEntry } from "../../src/writing/state";
import { EARLIER, TODAY, createWorld } from "./world";
import type { Machine, Tab } from "./world";

export interface Shape {
  machines: number;
  tabs: number;
  // Whether two tabs of one browser may have the same date open.
  shared: boolean;
}

interface Slot {
  machine: Machine;
  tab?: Tab | undefined;
  visit?: Visit | undefined;
}

// One entry in one tab, for as long as it is open.
interface Visit {
  machine: Machine;
  date: string;
  openedAt: number;
  endedAt: number;
  typedAt: number;
  // What was typed last, and the texts before it.
  typed?: string | undefined;
  before: Array<string>;
}

interface Word {
  visit: Visit;
  is: "wanted" | "undone" | "dropped";
  hasArrived: boolean;
}

type Step =
  | { do: "open" | "type"; slot: number; date: string }
  | { do: "undo" | "leave" | "return" | "freeze" | "thaw"; slot: number }
  | { do: "close" | "crash" | "convert" | "converted" | "keep" | "take"; slot: number }
  | { do: "deliver" | "reply" | "fail" | "loseReply"; index: number }
  | { do: "settle" }
  | { do: "wait"; ms: number };

export function steps({ machines, tabs }: Shape): fc.Arbitrary<Array<Step>> {
  const slot = fc.nat(machines * tabs - 1);
  const on = <Do extends string>(weight: number, ...names: Array<Do>) => ({
    weight,
    arbitrary: fc.record({ do: fc.constantFrom(...names), slot }),
  });
  const date = fc.constantFrom(TODAY, EARLIER);
  const index = fc.nat(3);
  const step = fc.oneof(
    { weight: 6, arbitrary: fc.record({ do: fc.constant("open" as const), slot, date }) },
    { weight: 20, arbitrary: fc.record({ do: fc.constant("type" as const), slot, date }) },
    on(4, "undo"),
    on(6, "leave", "return"),
    on(6, "freeze", "thaw"),
    on(4, "close", "crash"),
    on(3, "convert", "converted"),
    on(4, "keep", "take"),
    { weight: 16, arbitrary: fc.record({ do: fc.constantFrom("deliver", "reply"), index }) },
    { weight: 6, arbitrary: fc.record({ do: fc.constantFrom("fail", "loseReply"), index }) },
    { weight: 6, arbitrary: fc.record({ do: fc.constant("settle" as const) }) },
    {
      weight: 10,
      arbitrary: fc.record({
        do: fc.constant("wait" as const),
        ms: fc.constantFrom(100, 1000, 2000, 10_000, 31_000),
      }),
    },
  );
  return fc.array(step, { minLength: 10, maxLength: 90, size: "max" });
}

const wordsOf = (text: string) => text.split(" ").filter((word) => word !== "");

// Each typing adds a word of its own, so that the text of the end tells what became of each.
export async function simulate(shape: Shape, script: Array<Step>) {
  const world = createWorld();
  const slots: Array<Slot> = Array.from({ length: shape.machines }, () => world.machine()).flatMap(
    (machine) => Array.from({ length: shape.tabs }, () => ({ machine })),
  );
  const visits: Array<Visit> = [];
  const words = new Map<string, Word>();
  let clock = 0;

  const isAlone = shape.machines === 1 && !shape.shared;

  function decide(text: string, is: Word["is"], only?: Word["is"]) {
    for (const each of wordsOf(text)) {
      const word = words.get(each);
      if (word !== undefined && (only === undefined || word.is === only)) {
        word.is = is;
      }
    }
  }

  // Not left to the visit that typed a word: that one may have taken it back, and have saved that.
  function wantAgain(text: string, visit: Visit) {
    for (const each of wordsOf(text)) {
      const word = words.get(each);
      if (word !== undefined && word.is !== "wanted") {
        words.set(each, { visit, is: "wanted", hasArrived: false });
      }
    }
  }

  function end(slot: Slot) {
    if (slot.visit !== undefined) {
      slot.visit.endedAt = ++clock;
      slot.visit = undefined;
    }
  }

  function open(slot: Slot, date: string) {
    const { machine } = slot;
    const isTaken = slots.some(
      (other) => other !== slot && other.machine === machine && other.visit?.date === date,
    );
    if (isTaken && !shape.shared) {
      return;
    }
    end(slot);
    slot.tab ??= world.tab(machine);
    slot.tab.open(date);
    slot.visit = { machine, date, openedAt: ++clock, endedAt: Infinity, typedAt: 0, before: [] };
    visits.push(slot.visit);
  }

  async function arrive(tab: Tab) {
    await world.flush();
    const index = world.requests.findIndex(
      (other) => other.tab === tab && other.save === undefined,
    );
    if (index >= 0) {
      await world.deliver(index);
      await world.reply(
        world.replies.findIndex(({ request }) => request.tab === tab && !request.save),
      );
    }
  }

  function put(slot: Slot, visit: Visit, text: string) {
    visit.typed = text;
    visit.typedAt = ++clock;
    slot.tab?.writer?.type(text);
  }

  function type(slot: Slot) {
    const { visit, tab } = slot;
    const text = tab?.writer?.view().writing.text;
    if (visit === undefined || text === undefined) {
      return;
    }
    const word = `w${words.size + 1}`;
    words.set(word, { visit, is: "wanted", hasArrived: false });
    visit.before = text === visit.typed ? [...visit.before, text] : [text];
    put(slot, visit, `${text}${word} `);
  }

  function undo(slot: Slot) {
    const { visit, tab } = slot;
    const text = tab?.writer?.view().writing.text;
    const before = visit?.before.at(-1);
    if (visit === undefined || text !== visit.typed || text === undefined || before === undefined) {
      return;
    }
    decide(text.slice(before.length), "undone");
    visit.before = visit.before.slice(0, -1);
    put(slot, visit, before);
  }

  function choose(slot: Slot, own: boolean) {
    const { visit, tab } = slot;
    const writing = tab?.writer?.view().writing;
    if (visit === undefined || writing?.kind !== "conflict") {
      return;
    }
    const { text, theirs } = writing;
    visit.typed = undefined;
    visit.before = [];
    if (own) {
      wantAgain(text, visit);
      decide(theirs.body, "dropped");
      decide(text, "wanted");
      visit.typedAt = ++clock;
      tab?.writer?.keepOwn();
    } else {
      decide(text, "dropped");
      // Not wanted again: whoever took them back may have yet to save that.
      decide(theirs.body, "dropped", "undone");
      tab?.writer?.takeTheirs();
    }
  }

  async function comeForward({ tab }: Slot) {
    if (tab !== undefined) {
      await world.thaw(tab);
      tab.writer?.comeBack();
      tab.sendLeftovers();
    }
  }

  async function apply(step: Step) {
    if (step.do === "settle") {
      return world.settle();
    }
    if (step.do === "wait") {
      return world.wait(step.ms);
    }
    if ("index" in step) {
      const { length } =
        step.do === "deliver" || step.do === "fail" ? world.requests : world.replies;
      return world[step.do](step.index % Math.max(length, 1));
    }
    const slot = slots[step.slot];
    if (
      slot === undefined ||
      (slot.tab?.isFrozen === true && !["thaw", "crash"].includes(step.do))
    ) {
      return;
    }
    const writer = slot.tab?.writer;
    switch (step.do) {
      case "open":
        return open(slot, step.date);
      case "type":
        if (slot.visit === undefined) {
          open(slot, step.date);
        }
        if (slot.tab !== undefined && slot.tab.writer === undefined) {
          await arrive(slot.tab);
        }
        return type(slot);
      case "undo":
        return undo(slot);
      case "keep":
      case "take":
        return choose(slot, step.do === "keep");
      case "convert":
      case "converted":
        return writer?.compose(step.do === "convert");
      case "leave":
        return writer?.leave();
      case "return":
      case "thaw":
        return comeForward(slot);
      case "freeze":
        writer?.leave();
        if (slot.tab !== undefined) {
          slot.tab.isFrozen = true;
        }
        return;
      case "close":
        end(slot);
        return slot.tab?.close();
      case "crash":
        end(slot);
        slot.tab?.kill();
        slot.tab = undefined;
    }
  }

  // Not a loss: a browser keeps one draft for a date, that of the text typed last.
  const isTypedOver = (visit: Visit) =>
    visits.some(
      (other) =>
        other.machine === visit.machine &&
        other.date === visit.date &&
        other.typedAt > visit.typedAt &&
        other.openedAt < visit.endedAt,
    );

  const conflicting = () =>
    slots.filter(({ tab }) => tab?.writer?.view().writing.kind === "conflict");

  function check() {
    for (const { date, body, wasShown } of world.writes.splice(0)) {
      expect(wasShown, `replaced a text that was not shown: ${date} ${body}`).toBe(true);
      for (const each of wordsOf(body)) {
        Object.assign(words.get(each) ?? {}, { hasArrived: true });
      }
    }
    if (isAlone) {
      expect(conflicting(), "in conflict with itself").toEqual([]);
      expect(slots.flatMap(({ tab }) => tab?.conflicts ?? [])).toEqual([]);
    }
  }

  async function calm() {
    for (let round = 0; round < 3; round++) {
      await world.settle();
      await world.wait(10_000);
    }
    await world.settle();
    check();
  }

  async function solve() {
    for (let round = 0; round < 8; round++) {
      const [slot] = conflicting();
      if (slot === undefined) {
        return;
      }
      choose(slot, round % 2 === 0);
      await calm();
    }
    expect(conflicting(), "still in conflict").toEqual([]);
  }

  for (const step of script) {
    await apply(step);
    await world.flush();
    check();
  }

  // Every tab that is left gets through.
  for (const slot of slots) {
    slot.tab?.writer?.compose(false);
  }
  for (let round = 0; round < 2; round++) {
    for (const slot of slots) {
      await comeForward(slot);
    }
    await calm();
    await solve();
  }
  for (const slot of slots) {
    await comeForward(slot);
    await calm();
    const view = slot.tab?.writer?.view();
    if (view !== undefined) {
      expect(view).toMatchObject({ writing: { kind: "saved" }, late: false });
      const { body } = await world.stored(view.date);
      expect(isSameEntry(body, view.writing.text), `${view.writing.text} is not ${body}`).toBe(
        true,
      );
    }
  }

  // So does what the ended ones left behind.
  for (const slot of slots) {
    end(slot);
    slot.tab?.close();
  }
  await calm();
  for (const slot of slots) {
    slot.tab?.kill();
    slot.tab = world.tab(slot.machine);
    slot.tab.sendLeftovers();
    await calm();
    expect(slot.tab.conflicts).toEqual(slot.machine.drafts.dates());
    for (const date of slot.tab.conflicts) {
      open(slot, date);
      await calm();
      expect(slot.tab.writer?.view().writing.kind).toBe("conflict");
      await solve();
      end(slot);
      slot.tab.close();
      await calm();
    }
    expect(slot.machine.drafts.dates()).toEqual([]);
  }

  for (const [word, { visit, is, hasArrived }] of words) {
    const isThere = wordsOf((await world.stored(visit.date)).body).includes(word);
    if (is === "undone" && !shape.shared) {
      expect(isThere, `came back: ${word} of ${visit.date}`).toBe(false);
    }
    if (is === "wanted" && (hasArrived || !isTypedOver(visit))) {
      expect(isThere, `lost: ${word} of ${visit.date}`).toBe(true);
    }
  }
}
