import { DurableObject } from "cloudflare:workers";
import {
  applyUpdate,
  decodeSnapshot,
  encodeStateAsUpdate,
  encodeStateVector,
  equalSnapshots,
  snapshot,
} from "yjs";
import type { Doc } from "yjs";
import { bodyOf, documentFrom, isBlank } from "../src/entities/entries/document";
import { TODAY, decodeBytes, encodeBytes } from "../src/entities/entries/protocol";
import type {
  DatesRequest,
  SearchReply,
  SearchRequest,
  SyncReply,
  SyncRequest,
  SyncTarget,
} from "../src/entities/entries/protocol";
import { todayIn } from "../src/libraries/date";
import { bodiesToKeep } from "./history";
import type { Change } from "./history";
import { search } from "./search";
import { upgradeTables } from "./tables";

/** The whole diary: one object, because there is one user. */
export class Diary extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    upgradeTables(ctx.storage);
  }

  // Not async: an await between the read and the write would let another save run in between and be overwritten.
  sync(target: SyncTarget, request: SyncRequest): SyncReply {
    const today = todayIn();
    const date = target === TODAY ? today : target;
    if (date > today) {
      return { kind: "refused", reason: "later-date" };
    }
    const document = documentFrom(this.stateOf(date));
    const deviceHas = decodeSnapshot(decodeBytes(request.has));

    if (request.edits !== undefined) {
      const { whole } = request.edits;
      const edits = decodeBytes(request.edits.update);
      const before = bodyOf(document).toString();
      const had = snapshot(document);
      let removed = 0;
      bodyOf(document).observe(({ delta }) => {
        removed = delta.reduce((sum, part) => sum + (part.delete ?? 0), 0);
      });
      applyUpdate(document, edits);
      const has = snapshot(document);

      const incomplete =
        document.store.pendingStructs !== null || document.store.pendingDs !== null;
      const changed = !equalSnapshots(had, has);
      const madeApart = changed && !equalSnapshots(deviceHas, has);
      if (!whole && (incomplete || madeApart)) {
        return { kind: "send-whole" };
      }
      if (incomplete) {
        throw new Error("The device's whole document has gaps");
      }
      if (changed) {
        const device = madeApart ? bodyOf(documentFrom(edits)).toString() : undefined;
        this.store(date, document, { before, removed, device });
      }
    }
    return {
      kind: "synced",
      date,
      update: encodeBytes(encodeStateAsUpdate(document, encodeStateVector(deviceHas.sv))),
      serverHas: encodeBytes(encodeStateVector(document)),
    };
  }

  dates({ from, to }: DatesRequest): Array<string> {
    return this.ctx.storage.sql
      .exec<{ date: string }>("SELECT date FROM entries WHERE date BETWEEN ? AND ?", from, to)
      .toArray()
      .map(({ date }) => date);
  }

  search(request: SearchRequest): SearchReply {
    return search(this.ctx.storage.sql, request);
  }

  private stateOf(date: string): Uint8Array | undefined {
    const [row] = this.ctx.storage.sql
      .exec<{ state: ArrayBuffer }>("SELECT state FROM documents WHERE date = ?", date)
      .toArray();
    return row && new Uint8Array(row.state);
  }

  private store(date: string, document: Doc, from: Pick<Change, "before" | "removed" | "device">) {
    const { sql } = this.ctx.storage;
    const body = bodyOf(document).toString();
    const now = new Date();
    this.ctx.storage.transactionSync(() => {
      const last = sql
        .exec<{ at: string | null }>("SELECT max(saved_at) AS at FROM history WHERE date = ?", date)
        .one().at;
      const kept = bodiesToKeep({
        ...from,
        after: body,
        lastKeptAt: last === null ? undefined : Date.parse(last),
        now: now.getTime(),
      });
      for (const { reason, body: old } of kept) {
        sql.exec(
          "INSERT INTO history (date, saved_at, reason, body) VALUES (?, ?, ?, ?)",
          date,
          now.toISOString(),
          reason,
          old,
        );
      }
      // Kept for an emptied date too: without it, a stale tab would bring the deleted text back.
      sql.exec(
        "INSERT INTO documents (date, state) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET state = excluded.state",
        date,
        encodeStateAsUpdate(document),
      );
      if (isBlank(body)) {
        sql.exec("DELETE FROM entries WHERE date = ?", date);
      } else {
        sql.exec(
          "INSERT INTO entries (date, body) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET body = excluded.body",
          date,
          body,
        );
      }
    });
  }
}
