import { type } from "arktype";
import type { SavedEntry } from "../../entities/entries/entries";

const draftKey = (date: string) => `uuu:draft:${date}`;

const storedDraft = type("string.json.parse").to({
  body: "string",
  // ISO timestamp of the last keystroke. Compared with updatedAt as text,
  // which only orders ISO timestamps correctly.
  savedAt: "string.date.iso",
});

/** Unsaved text for one entry date, kept in this device's localStorage. */
export type Draft = typeof storedDraft.infer;

export function parseDraft(raw: string | null): Draft | null {
  if (raw === null) {
    return null;
  }
  const draft = storedDraft(raw);
  // Corrupt drafts (bad JSON or the wrong shape) are dropped.
  // oxlint-disable-next-line @nkzw/no-instanceof -- ArkType's only way to tell errors from data.
  return draft instanceof type.errors ? null : draft;
}

/** Offer a restore only when the draft is newer than the last save and actually differs from it. */
export function shouldOfferRestore(draft: Draft | null, saved: SavedEntry | null): draft is Draft {
  if (draft === null) {
    return false;
  }
  if (draft.body === (saved?.body ?? "")) {
    return false;
  }
  return saved === null || draft.savedAt > saved.updatedAt;
}

export function readDraft(date: string): Draft | null {
  return parseDraft(localStorage.getItem(draftKey(date)));
}

export function writeDraft(date: string, body: string, now: Date = new Date()): void {
  const draft: Draft = { body, savedAt: now.toISOString() };
  localStorage.setItem(draftKey(date), JSON.stringify(draft));
}

export function clearDraft(date: string): void {
  localStorage.removeItem(draftKey(date));
}
