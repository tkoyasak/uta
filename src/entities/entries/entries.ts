import { type } from "arktype";
import { EntryDate } from "../../libraries/date";

export interface SavedEntry {
  body: string;
  updatedAt: string;
}

// Kept apart from entries.functions.ts: TanStack Start rewrites that module, so @ark/aot fails the build there
// with "can't be precompiled in a module another plugin writes".
export const DateParam = type("string");

export const SaveEntryInput = type({ date: EntryDate, body: "string <= 200000" });

export const EntryDateRange = type({ from: EntryDate, to: EntryDate });

export const SearchQuery = type("string.trim").to("1 <= string <= 200");

export interface SearchHit {
  date: string;
  snippet: string;
}

export type SavePlan = { kind: "delete" } | { kind: "upsert"; body: string };

export function planSave(body: string): SavePlan {
  return body.trim() === "" ? { kind: "delete" } : { kind: "upsert", body };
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
