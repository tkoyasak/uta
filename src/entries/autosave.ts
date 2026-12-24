import type { Outbox } from "./outbox";
import type { Outcome, Page, Session } from "./session";

const PAUSE = 1000;
const RETRY = 5000;
const PATIENCE = 30_000;

export interface Trouble {
  /** Unsent text could not be sent for 30 seconds, or the server refused it. */
  unsendable: boolean;
  /** The device does not keep the text, so closing the tab loses it. */
  unstored: boolean;
}

interface Options {
  outbox: Outbox;
  onTrouble: (trouble: Trouble) => void;
}

/** Decides when the outbox sends. */
export class Autosave {
  private readonly outbox: Outbox;
  private readonly onTrouble: (trouble: Trouble) => void;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private alarm: ReturnType<typeof setTimeout> | undefined;
  /** When this tab began to send the text that is still unsent. */
  private waitingSince: number | undefined;
  private refused = false;
  private sending: Promise<void> = Promise.resolve();
  private page: Page | undefined;

  constructor({ outbox, onTrouble }: Options) {
    this.outbox = outbox;
    this.onTrouble = onTrouble;
  }

  async openDate(date: string, page: Page): Promise<Session> {
    this.page = page;
    const session = await this.outbox.openDate(date, page);
    void this.send();
    return session;
  }

  /** Call after each change that the user makes. */
  changed(): void {
    this.report();
    this.schedule(PAUSE);
  }

  get isAway(): boolean {
    return this.outbox.isAway;
  }

  /** Resolves when the last request to the server has ended, whatever its answer. */
  settled(): Promise<void> {
    return this.sending;
  }

  /** Sends now: the connection is back, or the page is in front again. */
  send(): Promise<void> {
    this.sending = this.sendNow();
    return this.sending;
  }

  private async sendNow(): Promise<void> {
    this.stop();
    if (this.outbox.hasUnsent && this.waitingSince === undefined) {
      this.waitingSince = Date.now();
      // A request that hangs ends too late to say so.
      this.alarm = setTimeout(() => this.report(), PATIENCE);
    }
    let outcome: Outcome = "unreachable";
    try {
      outcome = await this.outbox.flush();
    } catch (error) {
      reportError(error);
    }
    if (outcome === "sent" || !this.outbox.hasUnsent) {
      this.waitingSince = undefined;
      clearTimeout(this.alarm);
    }
    this.refused = outcome === "refused";
    this.report();
    if (outcome !== "sent") {
      this.schedule(RETRY);
    } else if (this.outbox.isBehind) {
      // Typed while the save was under way.
      this.schedule(PAUSE);
    }
  }

  leave(): void {
    this.stop();
    this.outbox.leave();
  }

  /** Answers a session when the page has to show that one instead of its own. */
  async comeBack(): Promise<Session | undefined> {
    const session = await this.outbox.comeBack();
    void this.send();
    return session;
  }

  private report(): void {
    const { waitingSince, refused } = this;
    this.onTrouble({
      unsendable: waitingSince !== undefined && (refused || Date.now() - waitingSince >= PATIENCE),
      unstored: this.outbox.losesText,
    });
  }

  private schedule(delay: number): void {
    this.stop();
    this.timer = setTimeout(() => {
      // Half-converted text has no use on the server, and each such save would leave rows in the history.
      if (this.page === undefined) {
        void this.send();
      } else {
        this.page.whenIdle(() => void this.send());
      }
    }, delay);
  }

  private stop(): void {
    clearTimeout(this.timer);
  }
}
