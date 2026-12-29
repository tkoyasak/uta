import { ANSWER_TIMEOUT } from "../calls/ask";
import type { LoadedEntry, Refusal } from "../diary/types";
import type { Drafts } from "./drafts";
import type { Save } from "./state";

// Drafts of dates that are not open are sent in the background. An editor holds its date meanwhile,
// so that no text is sent from two places at once.
export interface DateLocks {
  hold(date: string): { release(): Promise<void> };
  // Waits for the background to be done with the date.
  whenFree(date: string): Promise<void>;
  // Answers `undefined` for a date that is held.
  ifFree<T>(date: string, run: () => Promise<T>): Promise<T | undefined>;
}

// Passed in, not imported, so that tests can lose replies and end tabs.
export interface Device {
  load(target: string, signal?: AbortSignal): Promise<LoadedEntry>;
  // The last save of an open date has to outlive the page.
  save(date: string, save: Save, isLast?: boolean): Promise<Refusal | undefined>;
  drafts: Drafts;
  locks: DateLocks;
  later: (ms: number, run: () => void) => () => void;
  newVersion: () => string;
}

export function inTime<T>({ later }: Pick<Device, "later">, answer: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = later(ANSWER_TIMEOUT, () => reject(new Error("No answer")));
    void answer.then(resolve, reject).finally(cancel);
  });
}
