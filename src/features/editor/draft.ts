import { type } from "arktype";
import type { SavedEntry } from "../../entities/entries/entries";

const draftKey = (date: string) => `uta:draft:${date}`;

const storedDraft = type("string.json.parse").to({
  body: "string",
  typedAt: "number.epoch",
});

export type Draft = typeof storedDraft.infer;

export function parseDraft(raw: string | null): Draft | null {
  if (raw === null) {
    return null;
  }
  const draft = storedDraft(raw);
  // oxlint-disable-next-line @nkzw/no-instanceof -- ArkType's only way to tell errors from data.
  return draft instanceof type.errors ? null : draft;
}

export function shouldOfferRestore(draft: Draft | null, saved: SavedEntry | null): draft is Draft {
  if (draft === null) {
    return false;
  }
  if (draft.body === (saved?.body ?? "")) {
    return false;
  }
  return saved === null || draft.typedAt > Date.parse(saved.updatedAt);
}

export function readDraft(date: string): Draft | null {
  return parseDraft(localStorage.getItem(draftKey(date)));
}

export function writeDraft(date: string, body: string, now: Date = new Date()): void {
  const draft: Draft = { body, typedAt: now.getTime() };
  localStorage.setItem(draftKey(date), JSON.stringify(draft));
}

export function clearDraft(date: string): void {
  localStorage.removeItem(draftKey(date));
}
