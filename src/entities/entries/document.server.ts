import { YDurableObjects } from "y-durableobjects";
import { applyUpdate } from "yjs";
import { BODY_TEXT, seedUpdate, storedSnapshot } from "./entries";
import { getEntry, recordVersion, saveEntry } from "./entries.server";

const ENTRY_WRITE_DELAY_MS = 2000;

export class EntryDocument extends YDurableObjects<{ Bindings: Env }> {
  constructor(state: DurableObjectState, env: Env) {
    // stored() answers from memory, which is the stored state only when every update is
    // written before the next event; the default batches a second of updates that a crash loses.
    super(state, env, { flushInterval: 0 });
  }

  protected override async onStart(): Promise<void> {
    await super.onStart();
    if (this.doc.store.clients.size === 0) {
      const saved = await getEntry(this.date());
      if (saved) {
        applyUpdate(this.doc, seedUpdate(saved.body));
      }
    }
    this.doc.on("update", () => {
      void this.scheduleEntryWrite();
    });
  }

  stored(): Array<number> {
    return Array.from(storedSnapshot(this.doc));
  }

  override async alarm(): Promise<void> {
    await this.writeEntry(false);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await super.webSocketClose(ws);
    if (this.sessions.size === 0) {
      await this.writeEntry(true);
    }
  }

  private date(): string {
    const { name } = this.ctx.id;
    if (name === undefined) {
      throw new Error("EntryDocument must be addressed by its entry date");
    }
    return name;
  }

  private async scheduleEntryWrite(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + ENTRY_WRITE_DELAY_MS);
    }
  }

  // D1 calls do not hold the input gate, so an alarm and the last close would otherwise interleave:
  // both would record the same version, and an older body could reach D1 last.
  private writing: Promise<void> = Promise.resolve();

  private async writeEntry(closing: boolean): Promise<void> {
    const write = this.writing.then(async () => this.writeBody(closing));
    this.writing = write.catch(() => undefined);
    await write;
  }

  private async writeBody(closing: boolean): Promise<void> {
    const date = this.date();
    const body = this.doc.getText(BODY_TEXT).toString();
    const now = new Date();
    await saveEntry(date, body, now);
    await recordVersion(date, body, "server", now, closing);
  }
}
