import * as fc from "fast-check";
import { expect } from "vite-plus/test";
import { EARLIER, ELSEWHERE, TODAY, createWorld, isSameBody } from "./world";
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

// One date in one tab, for as long as it is open.
interface Visit {
  date: string;
  // What was typed last, and the texts before it.
  typed?: string | undefined;
  before: Array<string>;
}

interface Word {
  date: string;
  is: "wanted" | "undone" | "dropped";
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
  const words = new Map<string, Word>();

  const isAlone = shape.machines === 1 && !shape.shared;
  const isReady = ({ tab }: Slot) => tab !== undefined && tab.shown().state !== "loading";
  const isInConflict = ({ tab }: Slot) => tab?.shown().state === "conflict";
  const conflicting = () =>
    slots
      .values()
      .filter(isInConflict)
      .map(({ tab }) => tab?.shown())
      .toArray();

  function decide(some: Array<string>, is: Word["is"], only?: Word["is"]) {
    for (const each of some) {
      const word = words.get(each);
      if (word !== undefined && (only === undefined || word.is === only)) {
        word.is = is;
      }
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
    if (slot.tab === undefined) {
      slot.tab = world.open({ date, machine });
    } else {
      slot.tab.go(date);
    }
    slot.visit = { date, before: [] };
  }

  // Not left to chance: most typing would find no editor to go to.
  async function load(slot: Slot, tab: Tab) {
    await world.rest();
    while (!isReady(slot)) {
      const request = world.requests.find((each) => each.tab === tab && each.date === tab.date());
      if (request === undefined) {
        return;
      }
      await world.deliver(world.requests.indexOf(request));
      await world.reply(world.replies.findIndex((each) => each.request === request));
    }
  }

  function type(tab: Tab, visit: Visit) {
    const { text } = tab.shown();
    const word = `w${words.size + 1}`;
    words.set(word, { date: visit.date, is: "wanted" });
    visit.before = text === visit.typed ? [...visit.before, text] : [text];
    visit.typed = `${text}${word} `;
    tab.type(visit.typed);
  }

  function undo(tab: Tab, visit: Visit) {
    const { text } = tab.shown();
    const before = visit.before.at(-1);
    if (text !== visit.typed || before === undefined) {
      return;
    }
    decide(wordsOf(text.slice(before.length)), "undone");
    visit.before = visit.before.slice(0, -1);
    visit.typed = before;
    tab.type(before);
  }

  function choose(tab: Tab, visit: Visit, own: boolean): string {
    const { text, other = "" } = tab.shown();
    const [chosen, rejected] = own ? [text, other] : [other, text];
    visit.typed = undefined;
    visit.before = [];
    const kept = wordsOf(chosen);
    decide(
      wordsOf(rejected).filter((word) => !kept.includes(word)),
      "dropped",
      "wanted",
    );
    // Not wanted again: whoever took them back may have yet to save that.
    decide(kept, "dropped", "undone");
    if (own) {
      tab.keepOwn();
    } else {
      tab.takeOther();
    }
    return chosen;
  }

  async function comeForward({ tab }: Slot) {
    if (tab !== undefined) {
      await world.thaw(tab);
      tab.comeBack();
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
      return undefined;
    }
    if (step.do === "open") {
      return open(slot, step.date);
    }
    if (step.do === "type" && slot.visit === undefined) {
      open(slot, step.date);
    }
    const { tab, visit } = slot;
    if (tab === undefined) {
      return undefined;
    }
    switch (step.do) {
      case "type":
        if (visit !== undefined && !isReady(slot)) {
          await load(slot, tab);
        }
        return visit !== undefined && isReady(slot) ? type(tab, visit) : undefined;
      case "undo":
        return visit !== undefined && isReady(slot) ? undo(tab, visit) : undefined;
      case "keep":
      case "take":
        return visit !== undefined && isInConflict(slot)
          ? choose(tab, visit, step.do === "keep")
          : undefined;
      case "convert":
      case "converted":
        return tab.setConverting(step.do === "convert");
      case "leave":
        return tab.leave();
      case "return":
      case "thaw":
        return comeForward(slot);
      case "freeze":
        tab.leave();
        tab.isFrozen = true;
        return undefined;
      case "close":
        slot.visit = undefined;
        return tab.go(ELSEWHERE);
      case "crash":
        slot.visit = undefined;
        slot.tab = undefined;
        return tab.kill();
    }
  }

  function check() {
    for (const { date, body, wasSeen } of world.replaced.splice(0)) {
      expect(wasSeen, `replaced a text that was not shown: ${date} ${body}`).toBe(true);
    }
    if (isAlone) {
      expect(conflicting(), "in conflict with itself").toEqual([]);
      expect(slots.flatMap(({ tab }) => tab?.conflicts() ?? [])).toEqual([]);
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
    for (let round = 0; round < 12; round++) {
      const slot = slots.find(isInConflict);
      if (slot === undefined) {
        return;
      }
      // Not at once: a tab that the user turns to first learns what the others have saved.
      await comeForward(slot);
      await calm();
      const { tab, visit } = slot;
      if (tab !== undefined && visit !== undefined && isInConflict(slot)) {
        const chosen = choose(tab, visit, round % 2 === 0);
        await calm();
        const { text } = tab.shown();
        expect(isSameBody(text, chosen), `chose ${chosen}, but got ${text}`).toBe(true);
        decide(wordsOf(chosen), "wanted");
      }
    }
    expect(conflicting(), "still in conflict").toEqual([]);
  }

  for (const step of script) {
    await apply(step);
    await world.rest();
    check();
  }

  // Every tab that is left gets through.
  for (const { tab } of slots) {
    tab?.setConverting(false);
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
    if (slot.tab !== undefined && slot.visit !== undefined) {
      const { text, ...rest } = slot.tab.shown();
      expect(rest).toMatchObject({ state: "saved", isLate: false });
      const body = await world.bodyOf(slot.visit.date);
      expect(isSameBody(body, text), `shows ${text}, but the server has ${body}`).toBe(true);
    }
  }

  // So does what the ended ones left behind.
  for (const slot of slots) {
    slot.visit = undefined;
    slot.tab?.go(ELSEWHERE);
  }
  await calm();
  for (const slot of slots) {
    slot.tab?.kill();
    slot.tab = undefined;
  }
  for (const machine of new Set(slots.map((slot) => slot.machine))) {
    const tab = world.open({ date: ELSEWHERE, machine });
    const slot: Slot = { machine, tab };
    slots.push(slot);
    await calm();
    for (let round = 0; round < 8; round++) {
      const [date] = tab.conflicts();
      if (date === undefined) {
        break;
      }
      open(slot, date);
      await calm();
      expect(tab.shown().state, "a conflict that was named").toBe("conflict");
      await solve();
      slot.visit = undefined;
      tab.go(ELSEWHERE);
      await calm();
    }
    expect(tab.conflicts(), "still named as a conflict").toEqual([]);
    expect([...machine.items.values()], "left on the device").toEqual([]);
    tab.kill();
    slot.tab = undefined;
  }

  for (const [word, { date, is }] of words) {
    const isThere = wordsOf(await world.bodyOf(date)).includes(word);
    if (is === "undone" && !shape.shared) {
      expect(isThere, `came back: ${word} of ${date}`).toBe(false);
    }
    if (is === "wanted") {
      expect(isThere, `lost: ${word} of ${date}`).toBe(true);
    }
  }
}
