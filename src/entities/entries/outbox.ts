import { Doc } from "yjs";
import { todayIn } from "../../../shared/date";
import { TODAY } from "../../../shared/protocol";
import { Session, readRequest } from "./session";
import type { Outcome, Page, Post, Synced } from "./session";
import { combine, decodeUnsent, encodeUnsent, listUnsent } from "./unsent";
import type { Shelf } from "./unsent";

export type Release = () => void;

/** Answers undefined when another live tab has the key. With `wait`, it first gives that tab a moment to finish. */
export type Claim = (key: string, wait: boolean) => Promise<Release | undefined>;

export interface Device {
  shelf: Shelf;
  claim: Claim;
  post: Post;
  newKey: () => string;
}

const worst = (outcomes: Array<Outcome>): Outcome =>
  outcomes.find((outcome) => outcome === "refused") ??
  outcomes.find((outcome) => outcome === "unreachable") ??
  "sent";

/** All unsent text that this tab can send: the open date, and what closed tabs left for any date. */
export class Outbox {
  private readonly device: Device;
  private open: { session: Session; page: Page; release: Release } | undefined;
  /** Text of dates that were open and that the device refused to keep. It exists only here. */
  private readonly unstored = new Set<Session>();
  private readonly sending = new Map<Session, Release>();
  private visible = true;
  /** Opening a date and coming back take several steps, and must not run into each other. */
  private queue: Promise<unknown> = Promise.resolve();
  private today: Synced | undefined;

  constructor(device: Device) {
    this.device = device;
  }

  /** Whether closing the tab would lose text. */
  get losesText(): boolean {
    return this.unstored.size > 0 || this.open?.session.stored === false;
  }

  /** From leave() until comeBack(). */
  get isAway(): boolean {
    return !this.visible;
  }

  /** Whether the open date has text that the server has not confirmed. */
  get isBehind(): boolean {
    return this.open?.session.unsent === true;
  }

  get hasUnsent(): boolean {
    return this.unstored.size > 0 || this.isBehind || listUnsent(this.device.shelf).length > 0;
  }

  /** The server's date, or the device's when the server does not answer within `patience`. */
  async askToday(patience: Promise<unknown>): Promise<string> {
    const reply = await Promise.race([
      this.device.post(TODAY, readRequest(new Doc()), false),
      patience.then(() => undefined),
    ]);
    // The answer holds the entry too, so opening that date next needs no second request.
    this.today = reply?.kind === "synced" ? reply : undefined;
    return this.today?.date ?? todayIn();
  }

  openDate(date: string, page: Page): Promise<Session> {
    return this.inTurn(() => this.startSession(date, page));
  }

  async flush(): Promise<Outcome> {
    if (!this.visible || this.open?.session.isHeld === false) {
      return "unreachable";
    }
    const unstored = [...this.unstored].map(async (session) => {
      const outcome = await session.sync();
      if (!session.unsent) {
        this.unstored.delete(session);
      }
      return outcome;
    });
    return worst(
      await Promise.all([this.open?.session.sync() ?? "sent", ...unstored, this.sendLeftovers()]),
    );
  }

  /** The page is hidden or closing. A suspended tab must not keep its text from a tab that is opened later. */
  leave(): void {
    if (!this.visible) {
      return;
    }
    this.visible = false;
    for (const session of this.unstored) {
      session.sendLeaving();
    }
    this.open?.session.sendLeaving();
    this.open?.session.release();
    this.open?.release();
    for (const [session, release] of this.sending) {
      session.sendLeaving();
      session.release();
      release();
    }
  }

  /** Answers a new session when another tab took this one's text over. The page has to show that one. */
  async comeBack(): Promise<Session | undefined> {
    if (this.visible) {
      return undefined;
    }
    // Set before waiting for a turn, or a leave() in the meantime would be missed.
    this.visible = true;
    return this.inTurn(() => this.reclaim());
  }

  private inTurn<Value>(run: () => Promise<Value>): Promise<Value> {
    const result = this.queue.then(run);
    this.queue = result.catch(() => {});
    return result;
  }

  private async startSession(date: string, page: Page): Promise<Session> {
    const { shelf, claim, post, newKey } = this.device;
    this.close();
    const key = newKey();
    const release = (await claim(key, false)) ?? (() => {});
    await this.takeOver(date, key);
    const session = new Session({ date, key, shelf, post, page });
    this.open = { session, page, release };
    if (this.today?.date === date) {
      session.receive(this.today);
    }
    this.today = undefined;
    if (!this.visible) {
      // Hidden while it opened. leave() had nothing to give up then.
      session.release();
      release();
    }
    return session;
  }

  private async reclaim(): Promise<Session | undefined> {
    const { open, device } = this;
    if (open === undefined) {
      return undefined;
    }
    const { session, page } = open;
    const newKey = device.newKey();
    const [old, fresh] = await Promise.all([
      device.claim(session.currentKey, true),
      device.claim(newKey, false),
    ]);
    const release = () => {
      old?.();
      fresh?.();
    };
    // Removes this tab's text if a tab that died had taken it over already.
    listUnsent(device.shelf);
    if (session.resume(old !== undefined, newKey)) {
      open.release = release;
      if (!this.visible) {
        session.release();
        release();
      }
      return undefined;
    }
    release();
    return this.startSession(session.date, page);
  }

  private close(): void {
    if (this.open === undefined) {
      return;
    }
    const { session, release } = this.open;
    this.open = undefined;
    session.detach();
    session.sendLeaving();
    if (session.unsent && !session.stored) {
      this.unstored.add(session);
      return;
    }
    session.release();
    release();
  }

  private async takeOver(date: string, key: string): Promise<void> {
    const { shelf, claim } = this.device;
    for (const [session, release] of this.sending) {
      if (session.date === date) {
        // This tab is sending the text in the background, which can take long. The page needs it now.
        session.release();
        release();
      }
    }
    const keys = listUnsent(shelf).flatMap((left) => (left.date === date ? [left.key] : []));
    const claims = await Promise.all(
      keys.map(async (old) => ({ old, release: await claim(old, true) })),
    );
    const taken = claims.flatMap(({ old, release }) => {
      // Read after the claim: until then, another tab may have sent the text.
      const contents = release && decodeUnsent(shelf.read(old));
      return contents === undefined ? [] : [{ old, contents }];
    });
    const contents = combine(taken.map((left) => left.contents));
    const replaces = taken.map(({ old }) => old);
    if (contents !== undefined && shelf.write(key, encodeUnsent(date, contents, replaces))) {
      for (const old of replaces) {
        shelf.remove(old);
      }
    }
    for (const { release } of claims) {
      release?.();
    }
  }

  private async sendLeftovers(): Promise<Outcome> {
    const { shelf, claim, post } = this.device;
    const outcomes = listUnsent(shelf).map(async ({ key, date }): Promise<Outcome> => {
      const release = await claim(key, false);
      if (release === undefined) {
        return "sent";
      }
      const session = new Session({ date, key, shelf, post });
      if (!this.visible || !session.unsent) {
        release();
        return "sent";
      }
      this.sending.set(session, release);
      try {
        return await session.sync();
      } finally {
        this.sending.delete(session);
        release();
      }
    });
    return worst(await Promise.all(outcomes));
  }
}
