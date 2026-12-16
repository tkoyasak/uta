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

// The draft only backs up what autosave sends, so a full or blocked localStorage must not stop
// editing or saving, nor throw from autosave's onSaved.
function withStorage<T>(use: (storage: Storage) => T, fallback: T): T {
  try {
    return use(localStorage);
  } catch {
    return fallback;
  }
}

export function readDraft(date: string): Draft | null {
  return withStorage((storage) => parseDraft(storage.getItem(draftKey(date))), null);
}

export function writeDraft(date: string, body: string, now: Date = new Date()): void {
  const draft: Draft = { body, typedAt: now.getTime() };
  withStorage((storage) => storage.setItem(draftKey(date), JSON.stringify(draft)), undefined);
}

export function clearDraft(date: string): void {
  withStorage((storage) => storage.removeItem(draftKey(date)), undefined);
}
