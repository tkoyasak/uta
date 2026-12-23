import fc from "fast-check";
import { bodyOf } from "../../src/entities/entries/document";
import { Outbox } from "../../src/entities/entries/outbox";
import type { Claim } from "../../src/entities/entries/outbox";
import type { Page, Post, Session } from "../../src/entities/entries/session";
import type { Shelf } from "../../src/entities/entries/unsent";

/** Ways to break a part on purpose. The simulation has to notice each of them. */
export type Fault =
  | "forgetful shelf"
  | "claims for everyone"
  | "removes nothing"
  | "split characters";

const ACTIONS = [
  "type",
  "type",
  "type",
  "type",
  "delete",
  "send",
  "send",
  "send in background",
  "send in background",
  "crash",
  "crash while storing",
  "leave",
  "come back",
  "other date",
  "other date and leave",
  "new tab",
  "convert",
  "settle",
] as const;

const Step = fc.record({
  device: fc.nat(2),
  tab: fc.nat(1),
  action: fc.constantFrom(...ACTIONS),
  lost: fc.constantFrom("nothing", "nothing", "request", "reply"),
  at: fc.nat(500),
});
type Step = typeof Step extends fc.Arbitrary<infer Value> ? Value : never;

export const Steps = fc.array(Step, { minLength: 5, maxLength: 70, size: "max" });

/** Every character is typed once, so a lost or doubled one shows. Most take two UTF-16 units. */
const character = (index: number) =>
  String.fromCodePoint(
    index % 4 === 0 ? 0x4e_00 + index : (index % 4 === 1 ? 0x1_f3_00 : 0x2_00_00) + index,
  );

const tick = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

interface Disk {
  texts: Map<string, string>;
  claims: Map<string, Tab>;
}

class Tab {
  alive = true;
  /** Storage writes left before the tab dies. */
  writesLeft = Infinity;
  lost: Step["lost"] = "nothing";
  session: Session | undefined;
  outbox: Outbox;
  converting = false;
  jobs: Array<Promise<unknown>> = [];
  private waiting: Array<() => void> = [];
  private readonly page: Page = {
    whenIdle: (apply) => {
      this.waiting.push(apply);
      this.idle();
    },
    loaded: () => {},
  };

  constructor(disk: Disk, send: Post, newKey: () => string, fault: Fault | undefined) {
    const shelf: Shelf = {
      keys: () => [...disk.texts.keys()],
      read: (key) => disk.texts.get(key) ?? null,
      write: (key, value) => {
        if (this.spend() && !(fault === "forgetful shelf" && value.length % 3 === 0)) {
          disk.texts.set(key, value);
        }
        return true;
      },
      remove: (key) => {
        if (this.spend() && fault !== "removes nothing") {
          disk.texts.delete(key);
        }
      },
    };
    const claim: Claim = async (key, wait) => {
      for (let tries = wait ? 5 : 1; tries > 0; tries -= 1) {
        await tick();
        const owner = disk.claims.get(key);
        if (owner === undefined || !owner.alive || fault === "claims for everyone") {
          disk.claims.set(key, this);
          return () => {
            if (disk.claims.get(key) === this) {
              disk.claims.delete(key);
            }
          };
        }
      }
      return undefined;
    };
    const post: Post = async (target, request, leaving) => {
      const { lost } = this;
      this.lost = "nothing";
      await tick();
      if (!this.alive || lost === "request") {
        return undefined;
      }
      const reply = await send(target, request, leaving);
      await tick();
      return lost === "reply" ? undefined : reply;
    };
    this.outbox = new Outbox({ shelf, claim, post, newKey });
  }

  idle(): void {
    if (!this.converting) {
      for (const apply of this.waiting.splice(0)) {
        apply();
      }
    }
  }

  async show(date: string): Promise<void> {
    this.converting = false;
    this.idle();
    this.session = undefined;
    this.session = await this.outbox.openDate(date, this.page);
  }

  async comeBack(): Promise<void> {
    this.session = (await this.outbox.comeBack()) ?? this.session;
  }

  private spend(): boolean {
    if (this.writesLeft === 0) {
      this.alive = false;
    }
    this.writesLeft -= 1;
    return this.alive;
  }
}

export interface World {
  post: Post;
  dates: [string, string];
  bodyOnServer: (date: string) => Promise<string>;
  fault?: Fault;
}

/** Runs the steps, then lets every device finish sending. Throws when text was lost or doubled, or editors differ. */
export async function simulate(steps: Array<Step>, world: World): Promise<void> {
  const { post, dates, fault } = world;
  const typed = new Set<string>();
  const deleted = new Set<string>();
  /** Touched by the edit during which the tab died: the edit may be kept or not. */
  const uncertain = new Set<string>();
  let keys = 0;
  const newKey = () => `key-${(keys += 1)}`;

  const devices = await Promise.all(
    [0, 1, 2].map(async () => {
      const disk: Disk = { texts: new Map(), claims: new Map() };
      const start = async (date: string) => {
        const tab = new Tab(disk, post, newKey, fault);
        await tab.show(date);
        return { tab, date, away: false };
      };
      return { disk, start, tabs: [await start(dates[0]), await start(dates[0])] };
    }),
  );

  for (const step of steps) {
    const device = devices[step.device];
    const current = device.tabs[step.tab];
    if (!current.tab.alive) {
      device.tabs[step.tab] = await device.start(current.date);
      continue;
    }
    await act(step, current, device);
  }
  await finish();

  async function act(
    step: Step,
    current: { tab: Tab; date: string; away: boolean },
    device: (typeof devices)[number],
  ): Promise<void> {
    const { tab } = current;
    if (step.action === "come back" || (current.away && step.action !== "crash")) {
      current.away = false;
      await tab.comeBack();
      return;
    }
    switch (step.action) {
      case "type": {
        const added = character(typed.size);
        typed.add(added);
        edit(tab, step.at, 0, added);
        break;
      }
      case "delete": {
        edit(tab, step.at, 1, "");
        break;
      }
      case "send": {
        tab.converting = false;
        tab.idle();
        tab.lost = step.lost;
        await tab.outbox.flush();
        break;
      }
      case "send in background": {
        tab.lost = step.lost;
        tab.jobs.push(tab.outbox.flush());
        for (let wait = step.at % 6; wait > 0; wait -= 1) {
          await tick();
        }
        break;
      }
      case "crash": {
        tab.alive = false;
        break;
      }
      case "crash while storing": {
        tab.writesLeft = step.at % 4;
        break;
      }
      case "leave": {
        tab.lost = step.lost;
        tab.outbox.leave();
        current.away = true;
        break;
      }
      case "other date": {
        current.date = current.date === dates[0] ? dates[1] : dates[0];
        await tab.show(current.date);
        break;
      }
      case "other date and leave": {
        current.date = current.date === dates[0] ? dates[1] : dates[0];
        const opening = tab.show(current.date);
        for (let wait = step.at % 8; wait > 0; wait -= 1) {
          await tick();
        }
        tab.outbox.leave();
        await opening;
        current.away = true;
        break;
      }
      case "new tab": {
        tab.alive = false;
        device.tabs[step.tab] = await device.start(dates[step.at % 2]);
        break;
      }
      case "convert": {
        tab.converting = !tab.converting;
        tab.idle();
        break;
      }
      case "settle": {
        tab.converting = false;
        tab.idle();
        await Promise.all(tab.jobs.splice(0));
        break;
      }
    }
  }

  function edit(tab: Tab, at: number, remove: number, add: string): void {
    const { session } = tab;
    if (session === undefined) {
      throw new Error("No date is open");
    }
    const text =
      session.contents.kind === "addition"
        ? session.contents.text
        : bodyOf(session.contents.document).toString();
    const characters = Array.from(text);
    const index = at % (characters.length + 1);
    const from = characters.slice(0, index).join("").length;
    const gone = remove === 0 ? "" : (characters[index] ?? "");
    if (gone === "\n" || (gone === "" && add === "")) {
      return;
    }
    if (gone !== "") {
      deleted.add(gone);
    }
    change(session, text, from, gone, add);
    if (!tab.alive) {
      uncertain.add(gone);
      uncertain.add(add);
    }
  }

  function change(session: Session, text: string, from: number, gone: string, add: string): void {
    const units = fault === "split characters" ? Math.min(1, gone.length) : gone.length;
    if (session.contents.kind === "addition") {
      session.typed(text.slice(0, from) + add + text.slice(from + units));
      return;
    }
    const body = bodyOf(session.contents.document);
    if (units > 0) {
      body.delete(from, units);
    }
    body.insert(from, add);
    session.edited();
  }

  async function finish(): Promise<void> {
    const tabs = devices.flatMap((device) => device.tabs);
    for (const { tab } of tabs) {
      tab.writesLeft = Infinity;
      tab.converting = false;
      tab.idle();
    }
    await Promise.all(tabs.flatMap(({ tab }) => tab.jobs));
    for (const device of devices) {
      for (const [index, { tab, date }] of device.tabs.entries()) {
        if (tab.alive) {
          await tab.comeBack();
        } else {
          device.tabs[index] = await device.start(date);
        }
      }
    }
    for (let round = 0; round < 3; round += 1) {
      for (const { tab } of devices.flatMap((device) => device.tabs)) {
        tab.lost = "nothing";
        await tab.outbox.flush();
      }
    }
    await check();
  }

  async function check(): Promise<void> {
    const bodies = new Map(
      await Promise.all(dates.map(async (date) => [date, await world.bodyOnServer(date)] as const)),
    );
    const all = [...bodies.values()].join("");
    const counts = Map.groupBy(Array.from(all), (one) => one);
    for (const one of typed) {
      const count = counts.get(one)?.length ?? 0;
      const wrong = uncertain.has(one) ? count > 1 : count !== (deleted.has(one) ? 0 : 1);
      if (wrong) {
        throw new Error(`${one} is there ${count} times, deleted: ${deleted.has(one)}`);
      }
    }
    if (all.isWellFormed() === false || all.includes("\uFFFD")) {
      throw new Error("A character was broken");
    }
    for (const { disk, tabs } of devices) {
      for (const { tab, date } of tabs) {
        const contents = tab.session?.contents;
        const shown = contents?.kind === "edits" ? bodyOf(contents.document).toString() : "";
        if (shown !== bodies.get(date)) {
          throw new Error(`An editor differs: ${JSON.stringify([shown, bodies.get(date)])}`);
        }
      }
      if (disk.texts.size > 0) {
        throw new Error("A device still keeps text");
      }
    }
  }
}
