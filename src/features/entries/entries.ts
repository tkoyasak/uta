import { type } from "arktype";
import { EntryDate } from "../../libraries/date";

// Kept apart from entries.functions.ts: @ark/aot can't precompile definitions in modules TanStack Start rewrites.

/** What the server has for an entry date, or `null` when there is no entry. */
export interface SavedEntry {
  body: string;
  updatedAt: string;
}

export const EntryPageInput = type("string");

export const SaveEntryInput = type({ date: EntryDate, body: "string <= 200000" });

export const EntryDatesInput = type({ from: EntryDate, to: EntryDate });

export const SearchEntriesInput = type("string.trim").to("1 <= string <= 200");

/** One search hit: the entry date and the text around the match. */
export interface EntryHit {
  date: string;
  snippet: string;
}

export type SavePlan = { kind: "delete" } | { kind: "upsert"; body: string };

/** Saving a blank body deletes the entry; anything else is stored verbatim. */
export function planSave(body: string): SavePlan {
  return body.trim() === "" ? { kind: "delete" } : { kind: "upsert", body };
}

/**
 * The first match of `query` in `body` with `context.before` characters before it and
 * `context.after` after it, newlines collapsed to spaces and `…` where the text was cut. Falls back
 * to the start of the body when there is no match.
 */
export function snippetAround(
  body: string,
  query: string,
  context: { before: number; after: number },
): string {
  const at = Math.max(body.indexOf(query), 0);
  let start = Math.max(at - context.before, 0);
  let end = Math.min(at + query.length + context.after, body.length);
  // Do not cut a surrogate pair in half.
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
