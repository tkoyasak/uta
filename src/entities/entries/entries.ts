import { type } from "arktype";
import {
  decodeSnapshot,
  Doc,
  encodeSnapshot,
  encodeStateAsUpdate,
  snapshot,
  snapshotContainsUpdate,
} from "yjs";
import { EntryDate } from "../../libraries/date";

export const BODY_TEXT = "body";

export interface SavedEntry {
  body: string;
  updatedAt: string;
}

// Kept apart from entries.functions.ts: TanStack Start rewrites that module, so @ark/aot fails the build there
// with "can't be precompiled in a module another plugin writes".
export const DateParam = type("string");

export const SaveEntryInput = type({ date: EntryDate, body: "string <= 200000" });

export const EntryDateRange = type({ from: EntryDate, to: EntryDate });

export const VersionBody = type("string <= 200000");

export const SearchQuery = type("string.trim").to("1 <= string <= 200");

export interface SearchHit {
  date: string;
  snippet: string;
}

export type SavePlan = { kind: "delete" } | { kind: "upsert"; body: string };

export function planSave(body: string): SavePlan {
  return body.trim() === "" ? { kind: "delete" } : { kind: "upsert", body };
}

// A fixed clientID makes two seeds of one body the same Yjs items, so a seed repeated after a crash
// merges into one copy; with a random clientID the text would appear twice.
export function seedUpdate(body: string): Uint8Array {
  const doc = new Doc();
  doc.clientID = 0;
  doc.getText(BODY_TEXT).insert(0, body);
  return encodeStateAsUpdate(doc);
}

// A snapshot, not a state vector: deleting text moves no state vector, so a vector would call an
// unstored deletion stored and the device would evict it.
export function storedSnapshot(doc: Doc): Uint8Array {
  return encodeSnapshot(snapshot(doc));
}

export function isStoredOn(stored: Uint8Array, doc: Doc): boolean {
  return snapshotContainsUpdate(decodeSnapshot(stored), encodeStateAsUpdate(doc));
}

export const VERSION_INTERVAL_MS = 10 * 60 * 1000;

export type VersionSource = "server" | "device";

export function isVersionDue(
  body: string,
  newest: { body: string; recordedAt: number } | null,
  now: number,
  skipInterval: boolean,
): boolean {
  if (newest === null) {
    return body.trim() !== "";
  }
  if (body === newest.body) {
    return false;
  }
  return skipInterval || now - newest.recordedAt >= VERSION_INTERVAL_MS;
}

export function snippetAround(
  body: string,
  query: string,
  context: { before: number; after: number },
): string {
  const at = Math.max(body.indexOf(query), 0);
  let start = Math.max(at - context.before, 0);
  let end = Math.min(at + query.length + context.after, body.length);
  if (start > 0 && isLowSurrogate(body.charCodeAt(start))) {
    start -= 1;
  }
  if (end < body.length && isLowSurrogate(body.charCodeAt(end))) {
    end += 1;
  }
  const text = body.slice(start, end).replaceAll(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${text}${end < body.length ? "…" : ""}`;
}

const isLowSurrogate = (code: number) => code >= 0xdc_00 && code <= 0xdf_ff;
