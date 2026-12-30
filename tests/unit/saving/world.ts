import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import * as v from "valibot";
import { ANSWER_TIMEOUT } from "../../../src/calls/transport";
import { createDesk } from "../../../src/saving/desk";
import type { View } from "../../../src/saving/desk";
import { createDrafts } from "../../../src/saving/drafts";
import type { DraftStorage } from "../../../src/saving/drafts";
import type { Device } from "../../../src/saving/writing";
import { load, save, SaveSchema } from "../../../src/server/entries";
import { isBlank, NOTHING } from "../../../src/shared/text";
import type { Text } from "../../../src/shared/text";

export const TODAY = "2026-01-02";
export const EARLIER = "2026-01-01";
// Never typed in. It stands for any other date that a tab has open, and asks the server nothing.
export const ELSEWHERE = "1999-01-01";

// The real statements on SQLite, not a model of the server: what a save may replace is decided there.
function createDatabase(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  for (const name of ["0001_entries", "0002_texts"]) {
    sqlite.exec(readFileSync(new URL(`../../../migrations/${name}.sql`, import.meta.url), "utf8"));
  }
  const prepare = (sql: string, values: Array<string | null> = []) => ({
    bind: (...next: Array<string | null>) => prepare(sql, next),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: () => ({ results: sqlite.prepare(sql).all(...values) }),
  });
  const database = {
    prepare,
    batch: async (statements: Array<ReturnType<typeof prepare>>) =>
      statements.map((statement) => statement.all()),
  };
  // Not all of D1: the rest is never called.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions
  return database as unknown as D1Database;
}

// A browser: its tabs share the storage.
export interface Machine {
  items: Map<string, string>;
  storage: DraftStorage;
  failing: "never" | "when full" | "always";
  // Each text that was on one of its screens.
  seen: Set<string>;
  holds(text: string): boolean;
}

function createMachine(): Machine {
  const items = new Map<string, string>();
  const touch = (writing = false) => {
    if (machine.failing === "always" || (writing && machine.failing === "when full")) {
      throw new Error("The storage refuses");
    }
  };
  const machine: Machine = {
    items,
    storage: {
      getItem: (key) => (touch(), items.get(key) ?? null),
      setItem: (key, value) => (touch(true), void items.set(key, value)),
      removeItem: (key) => (touch(), void items.delete(key)),
      key: (index) => (touch(), [...items.keys()][index] ?? null),
      get length() {
        touch();
        return items.size;
      },
    },
    failing: "never",
    seen: new Set(),
    holds: (text) => [...items.values()].some((value) => value.includes(JSON.stringify(text))),
  };
  return machine;
}

// A tab of the app, as its user has it.
export interface Tab {
  machine: Machine;
  isAlive: boolean;
  isFrozen: boolean;
  // What reached the tab while it was frozen.
  mail: Array<() => void>;
  date(): string;
  shown(): { state: View["state"]; text: string; other: string | undefined; isLate: boolean };
  conflicts(): Array<string>;
  mayEnd(): boolean;
  go(date: string): void;
  type(text: string): void;
  setConverting(active: boolean): void;
  keepOwn(): void;
  takeOther(): void;
  leave(): void;
  comeBack(): void;
  kill(): void;
}

interface Request {
  tab: Tab;
  date: string;
  // Not for a load.
  text?: Text;
  isLeaving?: boolean;
  resolve(answer: Text): void;
  fail(): void;
}

interface Timer {
  at: number;
  tab: Tab;
  run(): void;
}

export const isSameBody = (one: string, other: string) =>
  one === other || (isBlank(one) && isBlank(other));
const seenAs = (date: string, body: string) => `${date} ${isBlank(body) ? "" : body}`;

const flush = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

function bring(tab: Tab, run: () => void) {
  if (tab.isFrozen) {
    tab.mail.push(run);
  } else if (tab.isAlive) {
    run();
  }
}

// Nothing arrives by itself: each request and each reply waits until it is delivered or lost.
export function createWorld() {
  const database = createDatabase();
  let now = 0;
  let serial = 0;
  const newId = () => `00000000-0000-4000-8000-${`${++serial}`.padStart(12, "0")}`;
  const tabs = new Set<Tab>();
  const timers = new Set<Timer>();
  const requests: Array<Request> = [];
  const replies: Array<{ request: Request; arrive(): void }> = [];
  // Each text that a save took the place of, and whether the device of the save had shown it.
  const replaced: Array<{ date: string; body: string; wasSeen: boolean }> = [];

  const bodyOf = async (date = TODAY) => (await load(database, date)).body;

  function deviceOf(tab: Tab): Device {
    const later: Device["later"] = (ms, run) => {
      const timer = { at: now + ms, tab, run };
      if (tab.isAlive) {
        timers.add(timer);
      }
      return () => void timers.delete(timer);
    };
    const send = (sent: Pick<Request, "date" | "text" | "isLeaving">) =>
      new Promise<Text>((resolve, reject) => {
        if (sent.date === ELSEWHERE) {
          resolve(NOTHING);
          return;
        }
        const fail = () => {
          cancelTimeout();
          reject(new TypeError("Failed to fetch"));
        };
        const cancelTimeout = later(ANSWER_TIMEOUT, fail);
        requests.push({
          tab,
          ...sent,
          resolve(answer) {
            cancelTimeout();
            resolve(answer);
          },
          fail,
        });
      });
    return {
      load: (date) => send({ date }),
      save: (date, text, isLeaving) => send({ date, text, isLeaving }),
      drafts: createDrafts(
        () => tab.machine.storage,
        () => now,
        newId,
      ),
      later,
      now: () => now,
      newId,
    };
  }

  function openTab(date: string, machine: Machine): Tab {
    // Not read from the desk each time: as in the app, the screen only follows when it is told.
    let screen: View;
    const tab: Tab = {
      machine,
      isAlive: true,
      isFrozen: false,
      mail: [],
      date: () => screen.date,
      shown: () => ({
        state: screen.state,
        text: screen.own.body,
        other: screen.other?.body,
        isLate: screen.isLate,
      }),
      conflicts: () => screen.conflicts,
      mayEnd: () => desk.mayEnd(),
      go: (next) => desk.go(next),
      type: (text) => screen.writing.type(text, screen.own),
      setConverting: (active) => screen.writing.setConverting(active),
      keepOwn: () => screen.other && screen.writing.choose(screen.own, screen.other),
      takeOther: () => screen.other && screen.writing.choose(screen.other, screen.own),
      leave: () => desk.leave(),
      comeBack: () => desk.sync(),
      kill() {
        tab.isAlive = false;
        tab.isFrozen = false;
        tabs.delete(tab);
        for (const timer of timers) {
          if (timer.tab === tab) {
            timers.delete(timer);
          }
        }
      },
    };
    const desk = createDesk(deviceOf(tab), date, () => {
      screen = desk.view();
    });
    screen = desk.view();
    tabs.add(tab);
    desk.sync();
    return tab;
  }

  // Lets the tabs go on, and their users look at the screens.
  async function rest() {
    await flush();
    for (const tab of tabs) {
      const { state, text, other } = tab.shown();
      if (state !== "loading") {
        for (const body of other === undefined ? [text] : [text, other]) {
          tab.machine.seen.add(seenAs(tab.date(), body));
        }
      }
    }
  }

  async function serve({ tab, date, text }: Request): Promise<Text> {
    if (text === undefined) {
      return load(database, date);
    }
    const valid = v.parse(SaveSchema, { date, text });
    const before = await bodyOf(date);
    const answer = await save(database, valid.date, valid.text);
    if (!isSameBody(before, answer.body)) {
      const wasSeen = tab.machine.seen.has(seenAs(date, before));
      replaced.push({ date, body: before, wasSeen });
    }
    return answer;
  }

  async function deliver(index = 0) {
    const [request] = requests.splice(index, 1);
    if (request !== undefined) {
      try {
        const answer = await serve(request);
        replies.push({ request, arrive: () => request.resolve(answer) });
      } catch {
        bring(request.tab, () => request.fail());
      }
    }
    await rest();
  }

  async function reply(index = 0) {
    const [next] = replies.splice(index, 1);
    if (next !== undefined) {
      bring(next.request.tab, () => next.arrive());
    }
    await rest();
  }

  return {
    requests,
    replies,
    replaced,
    bodyOf,
    machine: createMachine,
    open: ({ date = TODAY, machine = createMachine() } = {}) => openTab(date, machine),
    rest,
    deliver,
    reply,
    async settle() {
      await rest();
      // Not for ever: a tab that asks again at each answer would never end.
      for (let round = 0; requests.length + replies.length > 0; round++) {
        if (round > 500) {
          throw new Error("A tab goes on asking without a pause");
        }
        await (replies.length > 0 ? reply() : deliver());
      }
    },
    async wait(ms: number) {
      await rest();
      const end = now + ms;
      for (;;) {
        const next = [...timers]
          .filter(({ at, tab }) => at <= end && !tab.isFrozen)
          .toSorted((one, other) => one.at - other.at)[0];
        if (next === undefined) {
          break;
        }
        timers.delete(next);
        now = Math.max(now, next.at);
        next.run();
        await rest();
      }
      now = end;
    },
    // The tab gives up on the request, which can still arrive.
    async fail(index = 0) {
      const request = requests[index];
      if (request !== undefined) {
        bring(request.tab, () => request.fail());
      }
      await rest();
    },
    async drop(index = 0) {
      const [request] = requests.splice(index, 1);
      if (request !== undefined) {
        bring(request.tab, () => request.fail());
      }
      await rest();
    },
    async loseReply(index = 0) {
      const [lost] = replies.splice(index, 1);
      if (lost !== undefined) {
        bring(lost.request.tab, () => lost.request.fail());
      }
      await rest();
    },
    async thaw(tab: Tab) {
      tab.isFrozen = false;
      for (const run of tab.mail.splice(0)) {
        run();
        await rest();
      }
    },
    // What another device saves in the meantime.
    async writeElsewhere(body: string, date = TODAY) {
      const { version } = await load(database, date);
      await save(database, date, { body, version: { ...version, [newId()]: 1 } });
    },
  };
}

export type World = ReturnType<typeof createWorld>;
