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

/** Asks the server which day it is and for that day's entry, in one request. */
export const TODAY = "today";
export const SyncTarget = EntryDate.or(type.unit(TODAY));
export type SyncTarget = typeof SyncTarget.infer;

/** Asks which dates in a range have an entry. */
export const DatesRequest = type({ from: EntryDate, to: EntryDate });
export type DatesRequest = typeof DatesRequest.infer;

export const DatesReply = EntryDate.array();

/** `before` continues a search below the last date it has found. */
export const SearchRequest = type({ text: "1 <= string <= 200", "before?": EntryDate });
export type SearchRequest = typeof SearchRequest.infer;

export const SearchReply = type({
  hits: type({ date: EntryDate, snippet: "string" }).array(),
  hasMore: "boolean",
});
export type SearchReply = typeof SearchReply.infer;

export const encodeBytes = (bytes: Uint8Array): string => bytes.toBase64();
export const decodeBytes = (text: string): Uint8Array => Uint8Array.fromBase64(text);
