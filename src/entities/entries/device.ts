import { type } from "arktype";

// One key per date: tabs write these at the same time, and a shared set would lose one tab's write.
const UNSTORED = "uta:unstored:";
const OPENED = "uta:opened:";
const INDEX = "uta:entries";

export type Unstored = "text" | "blank";

const unstoredOf = (body: string): Unstored => (body.trim() === "" ? "blank" : "text");

export function markUnstored(date: string, body: string): void {
  localStorage.setItem(UNSTORED + date, unstoredOf(body));
}

export function clearUnstored(date: string): void {
  localStorage.removeItem(UNSTORED + date);
}

export function isUnstored(date: string): boolean {
  return localStorage.getItem(UNSTORED + date) !== null;
}

export function unstoredDates(): Map<string, Unstored> {
  const dates = new Map<string, Unstored>();
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(UNSTORED)) {
      dates.set(
        key.slice(UNSTORED.length),
        localStorage.getItem(key) === "text" ? "text" : "blank",
      );
    }
  }
  return dates;
}

const IndexDates = type("string.json.parse").to("string[]");

export function readIndex(): ReadonlySet<string> | null {
  const dates = IndexDates(localStorage.getItem(INDEX));
  // oxlint-disable-next-line @nkzw/no-instanceof -- ArkType documents `instanceof type.errors` as the check for a failed call.
  return dates instanceof type.errors ? null : new Set(dates);
}

export function writeIndex(dates: Iterable<string>): void {
  localStorage.setItem(INDEX, JSON.stringify([...dates]));
}

export function setIndexed(date: string, body: string): void {
  const dates = new Set(readIndex());
  if (unstoredOf(body) === "text") {
    dates.add(date);
  } else {
    dates.delete(date);
  }
  writeIndex(dates);
}

export function markedDates(
  index: ReadonlySet<string>,
  unstored: ReadonlyMap<string, Unstored>,
): Set<string> {
  const marked = new Set(index);
  for (const [date, kind] of unstored) {
    if (kind === "text") {
      marked.add(date);
    } else {
      marked.delete(date);
    }
  }
  return marked;
}

export function markOpened(date: string, now: number): void {
  localStorage.setItem(OPENED + date, String(now));
}

export function openedAt(date: string): number | null {
  const saved = localStorage.getItem(OPENED + date);
  return saved === null ? null : Number(saved);
}

export function forgetOpened(date: string): void {
  localStorage.removeItem(OPENED + date);
}

export const EVICT_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export function isEvictable(opened: number, now: number): boolean {
  return now - opened >= EVICT_AFTER_MS;
}

const DRAFT = "uta:draft:";

const StoredDraft = type("string.json.parse").to({ body: "string" });

export function draftsOnDevice(): Map<string, string> {
  const drafts = new Map<string, string>();
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(DRAFT)) {
      const draft = StoredDraft(localStorage.getItem(key));
      // oxlint-disable-next-line @nkzw/no-instanceof -- ArkType documents `instanceof type.errors` as the check for a failed call.
      if (!(draft instanceof type.errors)) {
        drafts.set(key.slice(DRAFT.length), draft.body);
      }
    }
  }
  return drafts;
}

export function clearDraft(date: string): void {
  localStorage.removeItem(DRAFT + date);
}

// A draft's base is unknown, so it is appended instead of applied as an edit, which could undo
// another device's later changes.
export function draftAddition(body: string, draft: string): string | null {
  if (draft.trim() === "" || body.endsWith(draft)) {
    return null;
  }
  if (body === "") {
    return draft;
  }
  const blankLine = body.endsWith("\n\n") ? "" : body.endsWith("\n") ? "\n" : "\n\n";
  return blankLine + draft;
}
