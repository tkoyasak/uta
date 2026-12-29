import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ANSWER_TIMEOUT } from "../../src/calls/ask";
import { isTooLong, readEntry, writeEntry } from "../../src/diary/diary.server";
import type { LoadedEntry } from "../../src/diary/types";
import type { DateLocks, Device } from "../../src/writing/device";
import { draftsIn } from "../../src/writing/drafts";
import type { DraftStorage, Drafts } from "../../src/writing/drafts";
import { createLeftoverSender } from "../../src/writing/leftovers";
import { loadEntry } from "../../src/writing/load";
import { isSameBody } from "../../src/writing/state";
import type { Save } from "../../src/writing/state";
import { createWriter } from "../../src/writing/writer";
import type { Writer } from "../../src/writing/writer";

export const TODAY = "2026-01-02";
export const EARLIER = "2026-01-01";

const LOCK_WAIT = 3000;

// The real statements on SQLite, not a model of the server: whether a save is refused is decided
// there.
function createDatabase(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../../migrations/0001_entries.sql", import.meta.url), "utf8"));
  const prepare = (sql: string, values: Array<string | null> = []) => ({
    bind: (...next: Array<string | null>) => prepare(sql, next),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    run() {
      const statement = sqlite.prepare(sql);
      return sql.startsWith("SELECT")
        ? { results: statement.all(...values) }
        : { results: [], meta: { changes: Number(statement.run(...values).changes) } };
    },
  });
  const database = {
    prepare,
    batch: async (statements: Array<ReturnType<typeof prepare>>) =>
      statements.map((statement) => statement.run()),
  };
  // Not all of D1: the rest is never called.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions
  return database as unknown as D1Database;
}

interface Request {
  tab: Tab;
  date: string;
  save?: Save | undefined;
  serve(): Promise<() => void>;
  fail(): void;
}

interface Timer {
  at: number;
  tab: Tab;
  run(): void;
}

// A browser: its tabs share the storage and the locks.
export interface Machine {
  items: Map<string, string>;
  storage: DraftStorage;
  // As a look into the storage, without the memory of a tab.
  drafts: Drafts;
  failing: "never" | "when full" | "always";
  held: Set<{ tab: Tab; date: string }>;
  sending: Set<{ tab: Tab; date: string; done: PromiseWithResolvers<void> }>;
  shown: Set<string>;
}

export interface Tab {
  machine: Machine;
  isAlive: boolean;
  isFrozen: boolean;
  mail: Array<() => void>;
  writer: Writer | undefined;
  conflicts: Array<string>;
  sendLeftovers: () => void;
  open(target: string): void;
  close(): void;
  kill(): void;
}

const flush = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

const shownAs = (date: string, body: string) => `${date} ${isSameBody(body, "") ? "" : body}`;

function createMachine(): Machine {
  const items = new Map<string, string>();
  const touch = (writing = false) => {
    if (machine.failing === "always" || (writing && machine.failing === "when full")) {
      throw new Error("The storage refuses");
    }
  };
  const storage: DraftStorage = {
    getItem: (key) => (touch(), items.get(key) ?? null),
    setItem: (key, value) => (touch(true), void items.set(key, value)),
    removeItem: (key) => (touch(), void items.delete(key)),
    key: (index) => (touch(), [...items.keys()][index] ?? null),
    get length() {
      touch();
      return items.size;
    },
  };
  const machine: Machine = {
    items,
    storage,
    drafts: draftsIn(() => storage),
    failing: "never",
    held: new Set(),
    sending: new Set(),
    shown: new Set(),
  };
  return machine;
}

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
  const timers = new Set<Timer>();
  const requests: Array<Request> = [];
  const replies: Array<{ request: Request; arrive(): void }> = [];
  const writes: Array<{ machine: Machine; date: string; body: string; wasShown: boolean }> = [];

  const stored = (date: string) => readEntry(database, date);

  async function store(machine: Machine, date: string, save: Save) {
    if (date > TODAY || isTooLong(save.body)) {
      throw new Error("The server refuses");
    }
    const before = await stored(date);
    const outcome = await writeEntry(database, { date, ...save });
    if (!outcome.saved) {
      return outcome.refusal;
    }
    if (before.version !== save.version) {
      const wasShown = machine.shown.has(shownAs(date, before.body));
      writes.push({ machine, date, body: save.body, wasShown });
    }
    return undefined;
  }

  function createTab(machine: Machine = createMachine()): Tab {
    function ask<T>(date: string, serve: () => Promise<T>, save?: Save) {
      return new Promise<T>((resolve, reject) => {
        requests.push({
          tab,
          date,
          save,
          async serve() {
            const answer = await serve();
            return () => resolve(answer);
          },
          fail: () => reject(new TypeError("Failed to fetch")),
        });
      });
    }

    function later(ms: number, run: () => void) {
      const timer = { at: now + ms, tab, run };
      if (tab.isAlive) {
        timers.add(timer);
      }
      return () => void timers.delete(timer);
    }

    const sendingOf = (date: string) => [...machine.sending].find((other) => other.date === date);

    const locks: DateLocks = {
      hold(date) {
        const own = { tab, date };
        machine.held.add(own);
        return { release: async () => void machine.held.delete(own) };
      },
      whenFree: (date) =>
        new Promise((resolve) => {
          later(LOCK_WAIT, resolve);
          void Promise.resolve(sendingOf(date)?.done.promise).then(resolve);
        }),
      async ifFree(date, run) {
        const isHeld = [...machine.held].some((other) => other.date === date);
        if (isHeld || sendingOf(date) !== undefined) {
          return undefined;
        }
        const own = { tab, date, done: Promise.withResolvers<void>() };
        machine.sending.add(own);
        try {
          return await run();
        } finally {
          machine.sending.delete(own);
          own.done.resolve();
        }
      },
    };

    const device: Device = {
      load: (target) =>
        ask(target, async () => {
          const date = target === "today" ? TODAY : target;
          return { date, today: TODAY, ...(await stored(date)) };
        }),
      save: (date, save) => ask(date, () => store(machine, date, save), structuredClone(save)),
      drafts: draftsIn(() => machine.storage),
      locks,
      later,
      newVersion: () => `v${++serial}`,
    };

    // Whether an entry that was asked for is still wanted.
    let visits = 0;

    function start(entry: LoadedEntry) {
      const writer = createWriter(entry, device);
      const look = () => {
        const { writing } = writer.view();
        machine.shown.add(shownAs(entry.date, writing.text));
        if (writing.kind === "conflict") {
          machine.shown.add(shownAs(entry.date, writing.theirs.body));
        }
      };
      look();
      writer.subscribe({ changed: look });
      tab.writer = writer;
      tab.sendLeftovers();
    }

    // As the page does: until there is an answer.
    function load(target: string, visit: number) {
      const retry = () => visit === visits && load(target, visit);
      const giveUp = later(ANSWER_TIMEOUT, retry);
      loadEntry(target, device).then(
        (entry) => {
          giveUp();
          if (visit === visits) {
            visits++;
            start(entry);
          }
        },
        () => {
          giveUp();
          later(1000, retry);
        },
      );
    }

    const tab: Tab = {
      machine,
      isAlive: true,
      isFrozen: false,
      mail: [],
      writer: undefined,
      conflicts: [],
      sendLeftovers: createLeftoverSender(device, (conflicts) => {
        tab.conflicts = conflicts;
      }),
      open(target) {
        tab.close();
        load(target, visits);
      },
      close() {
        visits++;
        void tab.writer?.close().then(tab.sendLeftovers);
        tab.writer = undefined;
      },
      kill() {
        visits++;
        tab.isAlive = false;
        tab.isFrozen = false;
        tab.writer = undefined;
        for (const timer of [...timers].filter((other) => other.tab === tab)) {
          timers.delete(timer);
        }
        for (const own of [...machine.held].filter((other) => other.tab === tab)) {
          machine.held.delete(own);
        }
        for (const own of [...machine.sending].filter((other) => other.tab === tab)) {
          machine.sending.delete(own);
          own.done.resolve();
        }
      },
    };
    return tab;
  }

  async function deliver(index = 0) {
    const [request] = requests.splice(index, 1);
    if (request === undefined) {
      return;
    }
    try {
      replies.push({ request, arrive: await request.serve() });
    } catch {
      bring(request.tab, () => request.fail());
    }
    await flush();
  }

  async function reply(index = 0) {
    const [next] = replies.splice(index, 1);
    if (next !== undefined) {
      bring(next.request.tab, () => next.arrive());
    }
    await flush();
  }

  async function settle() {
    await flush();
    while (requests.length + replies.length > 0) {
      await (replies.length > 0 ? reply() : deliver());
    }
  }

  async function wait(ms: number) {
    await flush();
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
      await flush();
    }
    now = end;
  }

  return {
    requests,
    replies,
    writes,
    stored,
    machine: createMachine,
    tab: createTab,
    flush,
    settle,
    wait,
    deliver,
    reply,
    // The page gives up on the request, which can still arrive.
    async fail(index = 0) {
      const request = requests[index];
      if (request !== undefined) {
        bring(request.tab, () => request.fail());
      }
      await flush();
    },
    async drop(index = 0) {
      const [request] = requests.splice(index, 1);
      if (request !== undefined) {
        bring(request.tab, () => request.fail());
      }
      await flush();
    },
    async loseReply(index = 0) {
      const [lost] = replies.splice(index, 1);
      if (lost !== undefined) {
        bring(lost.request.tab, () => lost.request.fail());
      }
      await flush();
    },
    async thaw(tab: Tab) {
      tab.isFrozen = false;
      for (const run of tab.mail.splice(0)) {
        run();
        await flush();
      }
    },
    // What another device saves in the meantime.
    async writeElsewhere(body: string, date = TODAY) {
      const { version } = await stored(date);
      const replaces = version === null ? [] : [version];
      await writeEntry(database, { date, body, version: `elsewhere-${++serial}`, replaces });
    },
  };
}

export type World = ReturnType<typeof createWorld>;

export async function openWriter(world: World, { date = TODAY, machine = world.machine() } = {}) {
  const tab = world.tab(machine);
  tab.open(date);
  await world.settle();
  const { writer } = tab;
  if (writer === undefined) {
    throw new Error("The entry did not open");
  }
  return { tab, writer, machine };
}
