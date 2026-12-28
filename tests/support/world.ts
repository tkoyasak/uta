import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { LoadedEntry, Refusal, Save } from "../../src/web/entries/api";
import type { Deps, Locks } from "../../src/web/entries/deps";
import { draftsIn } from "../../src/web/entries/draft";
import type { DraftStorage, Drafts } from "../../src/web/entries/draft";
import { openEntry } from "../../src/web/entries/entry";
import type { Entry } from "../../src/web/entries/entry";
import { watchLeftovers } from "../../src/web/entries/leftovers";
import { isWithinBodyLimit, readEntry, saveEntry } from "../../src/api/entries";

export const TODAY = "2026-01-02";
export const EARLIER = "2026-01-01";

const MIGRATIONS = new URL("../../migrations/", import.meta.url);
const migrations = readdirSync(MIGRATIONS)
  .toSorted()
  .map((name) => readFileSync(new URL(name, MIGRATIONS), "utf8"))
  .join("\n");

/** As much of D1 as `src/api/entries.ts` uses, on the SQLite that Node brings. */
function createDatabase(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(migrations);
  function prepare(sql: string) {
    const statement = sqlite.prepare(sql);
    let values: Array<string | null> = [];
    const prepared = {
      bind(...bound: Array<string | null>) {
        values = bound;
        return prepared;
      },
      first: async () => statement.get(...values) ?? null,
      execute() {
        if (sql.startsWith("SELECT")) {
          return { results: statement.all(...values), meta: { changes: 0 } };
        }
        return { results: [], meta: { changes: Number(statement.run(...values).changes) } };
      },
    };
    return prepared;
  }
  const database = {
    prepare,
    batch: async (statements: Array<ReturnType<typeof prepare>>) =>
      statements.map((statement) => statement.execute()),
  };
  // The rest of D1's surface is never called.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions
  return database as unknown as D1Database;
}

type Request = {
  tab: Tab;
  date: string;
  leaving: boolean;
  reject(error: Error): void;
} & (
  | { save?: undefined; resolve(answer: LoadedEntry): void }
  | { save: Save; resolve(refusal: Refusal | undefined): void }
);

interface Reply {
  request: Request;
  arrive: () => void;
}

export interface Write {
  date: string;
  from: string;
  to: string;
  device: Device;
  /** Whether the device had shown `from` to the user. */
  seen: boolean;
}

interface Timer {
  at: number;
  tab: Tab;
  run(): void;
}

interface Holder {
  name: string;
  mode: "shared" | "exclusive";
  tab: Tab;
}

interface Waiter extends Holder {
  grant(): void;
}

export interface Device {
  drafts: Drafts;
  held: Set<Holder>;
  queue: Array<Waiter>;
  /** Makes the storage throw, as a forbidden one does. */
  broken: boolean;
  /** Makes the storage take nothing new. */
  full: boolean;
  stored: Map<string, string>;
  /** Every body that a page of this device has shown, with its date. */
  seen: Set<string>;
  tab(): Tab;
}

export interface Tab {
  device: Device;
  alive: boolean;
  /** Nothing runs, as in a hidden tab on an iPhone. What arrives waits in `mail`. */
  frozen: boolean;
  mail: Array<() => void>;
  deps: Deps;
  entry: Entry | undefined;
  /** What the leftover saver reported last. */
  conflicts: Array<string>;
  open(target: string): Entry;
  saveLeftovers(): void;
  /** The tab is gone without a word, as in a crash. */
  kill(): void;
}

const flush = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

/** Runs what arrives in `tab`: at once, once it thaws, or never. */
function bring(tab: Tab, run: () => void) {
  if (tab.frozen) {
    tab.mail.push(run);
  } else if (tab.alive) {
    run();
  }
}

const shownAs = (date: string, body: string) => `${date} ${body.trim() === "" ? "" : body}`;

const grantable = ({ held }: Device, name: string, mode: Holder["mode"]) =>
  [...held].every(
    (holder) => holder.name !== name || (mode === "shared" && holder.mode === "shared"),
  );

function drain(device: Device) {
  const names = new Set<string>();
  for (const waiter of device.queue.slice()) {
    if (!names.has(waiter.name) && grantable(device, waiter.name, waiter.mode)) {
      device.queue.splice(device.queue.indexOf(waiter), 1);
      waiter.grant();
    } else {
      names.add(waiter.name);
    }
  }
}

function locksFor(device: Device, owner: () => Tab): Locks {
  return {
    request(name, { mode, ifAvailable }, held) {
      const tab = owner();
      return new Promise((resolve, reject) => {
        function grant() {
          const holder = { name, mode, tab };
          device.held.add(holder);
          queueMicrotask(() =>
            bring(tab, () => {
              void held({})
                .then(resolve, reject)
                .finally(() => {
                  device.held.delete(holder);
                  drain(device);
                });
            }),
          );
        }
        if (grantable(device, name, mode) && !device.queue.some((other) => other.name === name)) {
          grant();
        } else if (ifAvailable === true) {
          queueMicrotask(() => void held(null).then(resolve, reject));
        } else {
          device.queue.push({ name, mode, tab, grant });
        }
      });
    },
  };
}

export function createWorld() {
  const database = createDatabase();
  let now = 0;
  let serial = 0;
  const timers = new Set<Timer>();
  const requests: Array<Request> = [];
  const replies: Array<Reply> = [];
  /** Every body that the server replaced with another one. */
  const writes: Array<Write> = [];
  /** The body that each editor sent last. The simulation also notes here what arrived in one. */
  const bases = new WeakMap<Entry, string>();
  /** Every refusal that each editor has received, also those that it ignores. */
  const refusals = new WeakMap<Entry, Array<Refusal>>();
  const world = { today: TODAY, requests, replies, writes, bases, refusals };

  const stored = (date: string) => readEntry(database, date);

  /** Handles the request now, and returns what brings the answer back to the tab. */
  async function serve(request: Request): Promise<() => void> {
    const { date, save } = request;
    if (save === undefined) {
      const day = date === "today" ? world.today : date;
      const answer = { date: day, today: world.today, ...(await stored(day)) };
      return () => request.resolve(answer);
    }
    if (date > world.today) {
      throw new Error("The server answered 422");
    }
    if (!isWithinBodyLimit(save.body)) {
      throw new Error("The server answered 413");
    }
    const before = (await stored(date)).body;
    const outcome = await saveEntry(database, date, save);
    const refusal = outcome.saved ? undefined : outcome.refusedBy;
    const after = (await stored(date)).body;
    if (outcome.saved && before !== after) {
      const { device } = request.tab;
      const seen = device.seen.has(shownAs(date, before));
      writes.push({ date, from: before, to: after, device, seen });
    }
    return () => request.resolve(refusal);
  }

  function createDevice(): Device {
    const items = new Map<string, string>();
    const guard = (writing = false) => {
      if (device.broken || (writing && device.full)) {
        throw new Error(device.broken ? "SecurityError" : "QuotaExceededError");
      }
    };
    const storage: DraftStorage = {
      getItem: (key) => (guard(), items.get(key) ?? null),
      setItem: (key, value) => (guard(true), void items.set(key, value)),
      removeItem: (key) => (guard(), void items.delete(key)),
      key: (index) => (guard(), [...items.keys()][index] ?? null),
      get length() {
        guard();
        return items.size;
      },
    };
    const device: Device = {
      drafts: draftsIn(() => storage),
      held: new Set(),
      queue: [],
      broken: false,
      full: false,
      stored: items,
      seen: new Set(),
      tab: () => createTab(device),
    };
    return device;
  }

  function createTab(device: Device): Tab {
    const load = (date: string) =>
      new Promise<LoadedEntry>((resolve, reject) => {
        requests.push({ tab, date, leaving: false, resolve, reject });
      });
    const send: Deps["save"] = (date, save, options) =>
      new Promise((resolve, reject) => {
        const leaving = options?.leaving ?? false;
        requests.push({ tab, date, save: structuredClone(save), leaving, resolve, reject });
      });
    const deps: Deps = {
      load,
      save: send,
      drafts: device.drafts,
      locks: locksFor(device, () => tab),
      later(ms, run) {
        const timer = { at: now + ms, tab, run };
        if (tab.alive) {
          timers.add(timer);
        }
        return () => void timers.delete(timer);
      },
      newVersion: () => `v${++serial}`,
    };
    let sweep: (() => void) | undefined;
    const tab: Tab = {
      device,
      alive: true,
      frozen: false,
      mail: [],
      deps,
      entry: undefined,
      conflicts: [],
      open(target) {
        tab.entry?.close();
        const entry: Entry = openEntry(target, {
          ...deps,
          async save(date, save, options) {
            bases.set(entry, save.body);
            const refusal = await deps.save(date, save, options);
            if (refusal !== undefined) {
              refusals.set(entry, [...(refusals.get(entry) ?? []), refusal]);
            }
            return refusal;
          },
        });
        const look = () => {
          const { state } = entry;
          if (state.kind !== "loading") {
            device.seen.add(shownAs(state.date, state.body));
          }
          if (state.kind === "conflict") {
            device.seen.add(shownAs(state.date, state.serverBody));
          }
        };
        entry.subscribe(look);
        tab.entry = entry;
        return entry;
      },
      saveLeftovers() {
        sweep ??= watchLeftovers(deps, (conflicts) => {
          tab.conflicts = conflicts;
        });
        sweep();
      },
      kill() {
        tab.alive = false;
        tab.frozen = false;
        tab.entry = undefined;
        for (const timer of timers) {
          if (timer.tab === tab) {
            timers.delete(timer);
          }
        }
        for (const holder of device.held) {
          if (holder.tab === tab) {
            device.held.delete(holder);
          }
        }
        device.queue = device.queue.filter((waiter) => waiter.tab !== tab);
        drain(device);
      },
    };
    return tab;
  }

  /** The request reaches the server, and its reply starts the way back. */
  async function deliver(index = 0) {
    const [request] = requests.splice(index, 1);
    if (request === undefined) {
      return;
    }
    try {
      const arrive = await serve(request);
      if (request.tab.alive) {
        replies.push({ request, arrive });
      }
    } catch (error) {
      if (error instanceof Error) {
        bring(request.tab, () => request.reject(error));
      }
    }
    await flush();
  }

  async function reply(index = 0) {
    const [next] = replies.splice(index, 1);
    if (next !== undefined) {
      bring(next.request.tab, next.arrive);
    }
    await flush();
  }

  /** The device gives up on the request, which may still reach the server later. */
  async function fail(index = 0) {
    const request = requests[index];
    if (request !== undefined) {
      bring(request.tab, () => request.reject(new TypeError("Failed to fetch")));
    }
    await flush();
  }

  /** The request never reaches the server. */
  async function drop(index = 0) {
    await fail(index);
    requests.splice(index, 1);
  }

  async function loseReply(index = 0) {
    const [lost] = replies.splice(index, 1);
    if (lost !== undefined) {
      bring(lost.request.tab, () => lost.request.reject(new TypeError("Failed to fetch")));
    }
    await flush();
  }

  /** Delivers everything, oldest first, until nothing is on the way. */
  async function settle() {
    await flush();
    while (requests.length > 0 || replies.length > 0) {
      await (replies.length > 0 ? reply() : deliver());
    }
  }

  async function wait(ms: number) {
    await flush();
    const end = now + ms;
    for (;;) {
      let next: Timer | undefined;
      for (const timer of timers) {
        if (!timer.tab.frozen && timer.at <= end && (next === undefined || timer.at < next.at)) {
          next = timer;
        }
      }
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

  /** The tab goes on: its overdue timers and what arrived meanwhile, in either order. */
  async function thaw(tab: Tab, timersFirst: boolean) {
    tab.frozen = false;
    if (timersFirst) {
      await wait(0);
    }
    for (const run of tab.mail.splice(0)) {
      run();
      await flush();
    }
  }

  /** What another device does: it saves `body` over the body that the server has now. */
  async function writeElsewhere(body: string, date = TODAY) {
    const { version } = await stored(date);
    const replaces = version === null ? [] : [version];
    await saveEntry(database, date, { body, version: `elsewhere-${++serial}`, replaces });
  }

  return Object.assign(world, {
    writeElsewhere,
    device: createDevice,
    body: async (date: string) => (await stored(date)).body,
    stored,
    deliver,
    reply,
    fail,
    drop,
    loseReply,
    settle,
    wait,
    flush,
    thaw,
  });
}

export type World = ReturnType<typeof createWorld>;

/** Typing stops, and what follows from that arrives. */
export async function pause(world: World) {
  await world.wait(1000);
  await world.settle();
}

/** A tab with `date` open and loaded. */
export async function openTab(world: World, date = TODAY, device = world.device()) {
  const tab = device.tab();
  const entry = tab.open(date);
  await world.settle();
  return { tab, entry, device };
}
