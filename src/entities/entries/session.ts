import { Doc, applyUpdate, encodeSnapshot, encodeStateAsUpdate, snapshot } from "yjs";
import { addToEnd } from "./document";
import { decodeBytes, encodeBytes } from "./protocol";
import type { SyncReply, SyncRequest, SyncTarget } from "./protocol";
import { decodeUnsent, encodeUnsent } from "./unsent";
import type { Contents, Shelf } from "./unsent";

/** Answers undefined when the server gave no usable answer, whatever the reason. */
export type Post = (
  target: SyncTarget,
  request: SyncRequest,
  leaving: boolean,
) => Promise<SyncReply | undefined>;

export type Synced = Extract<SyncReply, { kind: "synced" }>;
export type Outcome = "sent" | "unreachable" | "refused";

export interface Page {
  /** Runs `apply` as soon as the user is not converting Japanese input. */
  whenIdle: (apply: () => void) => void;
  /** The body arrived while the page showed only typed text: `above` goes before that text. */
  loaded: (above: string, document: Doc) => void;
}

/** The origin of edits that came from the server. */
export const FROM_SERVER = Symbol("server");

export const readRequest = (document: Doc): SyncRequest => ({
  has: encodeBytes(encodeSnapshot(snapshot(document))),
});

interface Options {
  date: string;
  key: string;
  shelf: Shelf;
  post: Post;
  /** Absent when the text is only sent, for a date that is not open. */
  page?: Page;
}

/** One date in one tab: what the user typed, what the server confirmed, and the copy on the device in between. */
export class Session {
  readonly date: string;
  contents: Contents;
  /** False when the device refused to keep the text, so that closing the tab would lose it. */
  stored = true;
  /** Where the device keeps the text. */
  currentKey: string;
  /** Whether this tab is the only one that may add its typed text to the entry. */
  private held = true;
  private refused = false;
  private lastWritten: string | null = null;
  private revision = 0;
  private confirmed = 0;
  private running: Promise<Outcome> | undefined;
  private readonly shelf: Shelf;
  private readonly post: Post;
  private page: Page | undefined;
  /** Sent from what a closed tab left, and never shown. */
  private readonly leftover: boolean;

  constructor({ date, key, shelf, post, page }: Options) {
    this.date = date;
    this.currentKey = key;
    this.shelf = shelf;
    this.post = post;
    this.page = page;
    this.leftover = page === undefined;
    this.lastWritten = shelf.read(key);
    const left = decodeUnsent(this.lastWritten);
    this.contents = left ?? { kind: "addition", text: "" };
    this.revision = left === undefined ? 0 : 1;
  }

  get isHeld(): boolean {
    return this.held;
  }

  /** The server's last answer was that it does not take this date. */
  get wasRefused(): boolean {
    return this.refused;
  }

  get unsent(): boolean {
    return this.revision > this.confirmed;
  }

  /** The page changed the document. */
  edited(): void {
    this.revision += 1;
    this.keep();
  }

  /** The page changed the text typed without a body. Not to be called between release and resume. */
  typed(text: string): void {
    this.contents = { kind: "addition", text };
    this.revision += 1;
    if (text === "") {
      this.confirmed = this.revision;
    }
    this.keep();
  }

  receive(reply: Synced): void {
    if (this.contents.kind === "addition") {
      this.load(reply);
    } else {
      this.merge(this.contents.document, reply);
    }
  }

  sync(): Promise<Outcome> {
    this.running ??= this.run()
      .then((outcome) => {
        this.refused = outcome === "refused";
        return outcome;
      })
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  /** The page that showed the text shows another date from now on. */
  detach(): void {
    this.page = undefined;
  }

  /** Another tab may take the text over from now on. */
  release(): void {
    this.held = false;
  }

  /** Sends edits before the page goes away. An addition stays on the device, because it needs an answer first. */
  sendLeaving(): void {
    if (this.unsent && this.contents.kind === "edits") {
      // Not sync(): it would wait for a save under way, and the page may be gone by then.
      void this.exchange(this.contents, true);
    }
  }

  /** Answers false when another tab took the typed text over, so that this page has to open the date again. */
  resume(held: boolean, newKey: string): boolean {
    if (!held || this.shelf.read(this.currentKey) !== this.lastWritten) {
      // Text that is not stored exists only here, so it stays, even if an older copy of it was taken over.
      if (this.contents.kind === "addition" && this.unsent && this.stored) {
        return false;
      }
      this.currentKey = newKey;
      this.lastWritten = null;
    }
    this.held = true;
    this.keep();
    return true;
  }

  private async run(): Promise<Outcome> {
    if (this.contents.kind === "addition") {
      const reply = await this.post(this.date, readRequest(new Doc()), false);
      if (reply?.kind !== "synced") {
        return reply === undefined ? "unreachable" : "refused";
      }
      await new Promise<void>((resolve) => {
        this.whenIdle(() => {
          this.load(reply);
          resolve();
        });
      });
      if (!this.stored && this.leftover) {
        // The copy on the device is still an addition. Sent now, it would be added again if the reply got lost.
        // A page sends all the same: its text may exist only here, and lost text is worse than doubled text.
        return "unreachable";
      }
      if (!this.unsent) {
        return "sent";
      }
    }
    return this.contents.kind === "edits" ? this.exchange(this.contents, false) : "unreachable";
  }

  private async exchange(
    contents: Extract<Contents, { kind: "edits" }>,
    leaving: boolean,
  ): Promise<Outcome> {
    const { document, serverHas } = contents;
    const { revision } = this;
    const request = readRequest(document);
    // Encoded before the first await, so that both attempts send the same edits.
    const whole = { update: encodeBytes(encodeStateAsUpdate(document)), whole: true };
    let edits: SyncRequest["edits"] = undefined;
    if (this.unsent) {
      edits =
        serverHas === undefined
          ? whole
          : { update: encodeBytes(encodeStateAsUpdate(document, serverHas)), whole: false };
    }
    let reply = await this.post(this.date, edits ? { ...request, edits } : request, leaving);
    if (reply?.kind === "send-whole") {
      reply = await this.post(this.date, { ...request, edits: whole }, leaving);
    }
    if (reply?.kind !== "synced") {
      return reply === undefined ? "unreachable" : "refused";
    }
    const answer = reply;
    contents.serverHas = decodeBytes(reply.serverHas);
    this.confirmed = Math.max(this.confirmed, revision);
    this.keep();
    this.whenIdle(() => this.merge(document, answer));
    return "sent";
  }

  /**
   * Not while there are unsent edits: merged here, they would no longer look made apart to the server, and it would
   * not keep both sides in the history. The next save brings the same update again.
   */
  private merge(document: Doc, reply: Synced): void {
    if (!this.unsent) {
      applyUpdate(document, decodeBytes(reply.update), FROM_SERVER);
    }
  }

  private load(reply: Synced): void {
    // Not held: another tab may already have added this text to the entry.
    if (this.contents.kind === "edits" || !this.held) {
      return;
    }
    const { text } = this.contents;
    const document = new Doc();
    applyUpdate(document, decodeBytes(reply.update), FROM_SERVER);
    const above = addToEnd(document, text);
    this.contents = { kind: "edits", document, serverHas: decodeBytes(reply.serverHas) };
    // Written before the edits are sent. If the tab dies after sending, the text must not come back as an addition.
    this.keep();
    this.page?.loaded(above, document);
  }

  private whenIdle(apply: () => void): void {
    if (this.page === undefined) {
      apply();
    } else {
      this.page.whenIdle(apply);
    }
  }

  private keep(): void {
    // Once released, the key may hold newer text of another tab.
    if (!this.held && this.shelf.read(this.currentKey) !== this.lastWritten) {
      return;
    }
    if (!this.unsent) {
      this.shelf.remove(this.currentKey);
      this.lastWritten = null;
      this.stored = true;
      return;
    }
    const value = encodeUnsent(this.date, this.contents);
    this.stored = this.shelf.write(this.currentKey, value);
    if (this.stored) {
      this.lastWritten = value;
    }
  }
}
