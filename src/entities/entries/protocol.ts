import { type } from "arktype";
import { EntryDate } from "../../libraries/date";

/**
 * One request reads and saves a date. `has` is a Yjs snapshot of the device's document: what it holds, not the text.
 * `whole` says that `edits` is the device's whole document and not only what it believes the server lacks.
 */
export const SyncRequest = type({
  has: "string > 0",
  "edits?": { update: "string > 0", whole: "boolean" },
});
export type SyncRequest = typeof SyncRequest.infer;

export const SyncReply = type({
  kind: "'synced'",
  date: EntryDate,
  update: "string",
  serverHas: "string",
})
  .or({ kind: "'send-whole'" })
  .or({ kind: "'refused'", reason: "'later-date'" });
export type SyncReply = typeof SyncReply.infer;

export type SyncTarget = string;
/** Asks the server which day it is and for that day's entry, in one request. */
export const TODAY = "today";

export const encodeBytes = (bytes: Uint8Array): string => bytes.toBase64();
export const decodeBytes = (text: string): Uint8Array => Uint8Array.fromBase64(text);
