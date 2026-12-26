import type { loadEntry, saveEntry } from "./api";
import type { Drafts } from "./draft";

export const REQUEST_TIMEOUT = 10_000;

/** The part of `navigator.locks` that keeps two users of one draft apart. */
export interface Locks {
  request<T>(
    name: string,
    options: { mode: "shared" | "exclusive"; ifAvailable?: boolean },
    held: (lock: object | null) => Promise<T>,
  ): Promise<T>;
}

/** What saving needs from the device, passed in so that tests can lose replies and end tabs. */
export interface Deps {
  load: typeof loadEntry;
  save: typeof saveEntry;
  drafts: Drafts;
  locks: Locks;
  /** Runs `run` after `ms`, unless the returned function is called first. */
  later(ms: number, run: () => void): () => void;
  newVersion(): string;
}
