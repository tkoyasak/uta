import { lasting } from "../calls/transport";
import { fetchEntry, saveEntry } from "../diary/diary.functions";
import type { DateLocks, Device } from "./device";
import { draftsIn } from "./drafts";

// Not without an end: a lock that the browser does not give must not keep the entry from opening.
// Without it, the same text can be sent from two places, which risks a conflict, not text.
const LOCK_WAIT = 3000;

const lockOf = (date: string) => `uta:draft:${date}`;

const locks: DateLocks = {
  hold(date) {
    const { promise, resolve } = Promise.withResolvers<void>();
    const held = navigator.locks
      .request(lockOf(date), { mode: "shared" }, () => promise)
      .catch(() => {});
    return {
      release() {
        resolve();
        return held;
      },
    };
  },
  whenFree: (date) =>
    new Promise((resolve) => {
      setTimeout(resolve, LOCK_WAIT);
      navigator.locks.request(lockOf(date), { mode: "shared" }, () => {}).then(resolve, resolve);
    }),
  ifFree: async (date, run) =>
    navigator.locks.request(lockOf(date), { ifAvailable: true }, (lock) =>
      lock === null ? undefined : run(),
    ),
};

export const createDevice = (): Device => ({
  load: (target, signal) => fetchEntry({ data: { date: target }, ...(signal && { signal }) }),
  async save(date, save, isLast = false) {
    const call = () => saveEntry({ data: { date, ...save } });
    const outcome = await (isLast ? lasting(call) : call());
    return outcome.saved ? undefined : outcome.refusal;
  },
  drafts: draftsIn(() => localStorage),
  locks,
  later(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  newVersion: () => crypto.randomUUID(),
});
