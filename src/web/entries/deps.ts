import type { loadEntry, saveEntry } from "./api";
import type { Drafts } from "./draft";

export const REQUEST_TIMEOUT = 10_000;

export interface Locks {
  request<T>(
    name: string,
    options: { mode: "shared" | "exclusive"; ifAvailable?: boolean },
    held: (lock: object | null) => Promise<T>,
  ): Promise<T>;
}

// Passed in, not imported, so that tests can lose replies and end tabs.
export interface Deps {
  load: typeof loadEntry;
  save: typeof saveEntry;
  drafts: Drafts;
  locks: Locks;
  later(ms: number, run: () => void): () => void;
  newVersion(): string;
}
