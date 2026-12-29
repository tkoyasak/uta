import { ANSWER_TIMEOUT, retryDelay } from "../calls/ask";
import type { LoadedEntry } from "../diary/types";
import { inTime } from "./device";
import type { Device } from "./device";
import {
  answer,
  draftOf,
  keepOwn,
  lastVersionOf,
  open,
  refresh,
  send,
  takeTheirs,
  type,
} from "./state";
import type { Writing } from "./state";

const TYPING_PAUSE = 1000;
const LATE_AFTER = 30_000;

export type View = Pick<LoadedEntry, "date" | "today"> & { writing: Writing; late: boolean };

interface Listener {
  changed(view: View): void;
  // The server's text took the place of what was in the editor.
  replaced(text: string): void;
}

export type Writer = ReturnType<typeof createWriter>;

export function createWriter(entry: LoadedEntry, device: Device) {
  const { date } = entry;
  const { drafts } = device;
  const lock = device.locks.hold(date);
  const listeners = new Set<Partial<Listener>>();
  let state = open(entry, drafts.read(date));
  let { today } = entry;
  let late = false;
  let closed = false;
  let failures = 0;
  // Set when the page comes back, until the server's text has been looked at again.
  let behind = false;
  let returns = 0;
  let converting = false;
  // An answer that would change the text under a conversion.
  let held: (() => void) | undefined;
  let cancelTimer: (() => void) | undefined;
  let cancelLate: (() => void) | undefined;

  const view = (): View => ({ date, today, writing: state, late });

  function publish() {
    for (const listener of listeners) {
      listener.changed?.(view());
    }
  }

  function stopTimer() {
    cancelTimer?.();
    cancelTimer = undefined;
  }

  function schedule(ms: number, run: () => void) {
    stopTimer();
    cancelTimer = device.later(ms, () => {
      cancelTimer = undefined;
      if (!converting) {
        run();
      }
    });
  }

  function plan() {
    if (state.kind === "unsaved" || state.kind === "saving") {
      schedule(TYPING_PAUSE, () => void sendNow());
      return;
    }
    stopTimer();
    if (state.kind === "saved" && behind) {
      refreshNow();
    }
  }

  function become(next: Writing) {
    state = next;
    if (state.kind !== "saving") {
      cancelLate?.();
      cancelLate = undefined;
      late = false;
    }
    // Not while a save is on the way: each key would put off the next try.
    if (state.kind !== "saving" || cancelTimer === undefined) {
      plan();
    }
    publish();
  }

  function show(next: Writing) {
    const { text } = state;
    failures = 0;
    become(next);
    if (next.text !== text) {
      for (const listener of listeners) {
        listener.replaced?.(next.text);
      }
    }
  }

  function settle(next: Writing) {
    const draft = draftOf(next);
    if (draft === undefined) {
      drafts.forget(date, state.text, lastVersionOf(state));
    } else {
      drafts.update(date, draft, draftOf(state));
    }
    show(next);
  }

  // Not under a conversion: the text must not change there. The answer is looked at again when the
  // conversion ends.
  function holdBack(next: Writing, again: () => void): boolean {
    if (!converting || (next.text === state.text && next.kind !== "conflict")) {
      return false;
    }
    stopTimer();
    held = again;
    return true;
  }

  function sendNow(isLast = false): Promise<void> {
    const next = send(state, device.newVersion);
    const { save } = next;
    // Not after it is sent: a crash would leave a draft that conflicts with this save.
    drafts.update(
      date,
      { body: next.text, replaces: next.replaces, sent: save.version },
      draftOf(state),
    );
    schedule(ANSWER_TIMEOUT, () => void sendNow());
    become(next);
    cancelLate ??= device.later(LATE_AFTER, () => {
      late = true;
      publish();
    });
    return device.save(date, save, isLast).then(
      function answered(refusal) {
        const settled = answer(state, save, refusal);
        if (settled === state) {
          return;
        }
        if (closed) {
          // Not kept in any other case: the draft may be gone since, and would come back.
          if (settled.kind === "saved") {
            drafts.forget(date, state.text, lastVersionOf(state));
          }
        } else if (!holdBack(settled, () => answered(refusal))) {
          settle(settled);
        }
      },
      () => {
        if (!closed && state.kind === "saving" && state.save.version === save.version) {
          schedule(retryDelay(++failures), () => void sendNow());
        }
      },
    );
  }

  function refreshNow() {
    const from = state;
    const since = returns;
    const isSuperseded = () => closed || state !== from || returns !== since;
    schedule(ANSWER_TIMEOUT, refreshNow);
    device.load(date).then(
      function answered(loaded) {
        const next = refresh(state, loaded);
        if (isSuperseded() || holdBack(next, () => answered(loaded))) {
          return;
        }
        behind = false;
        ({ today } = loaded);
        show(next);
      },
      () => {
        if (!isSuperseded()) {
          schedule(retryDelay(++failures), refreshNow);
        }
      },
    );
  }

  const isUnsaved = () => state.kind === "unsaved" || state.kind === "saving";

  if (isUnsaved()) {
    void sendNow();
  } else {
    drafts.forget(date, drafts.read(date)?.body ?? "");
  }

  return {
    view,
    subscribe(listener: Partial<Listener>) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    // Whether the text would survive the page.
    isKept: () => state.kind === "saved" || drafts.isStored(date, state.text),
    type(text: string) {
      if (closed || text === state.text) {
        return;
      }
      const next = type(state, text);
      const draft = draftOf(next);
      if (draft === undefined) {
        drafts.forget(date, state.text);
      } else {
        drafts.overwrite(date, draft, draftOf(state));
      }
      become(next);
    },
    setConverting(active: boolean) {
      converting = active;
      if (active || closed) {
        return;
      }
      const again = held;
      held = undefined;
      again?.();
      // One that ran out during the conversion did nothing.
      if (cancelTimer === undefined) {
        plan();
      }
    },
    // The page may not come back.
    leave() {
      if (!closed && isUnsaved()) {
        void sendNow(true);
      }
    },
    comeBack() {
      if (closed) {
        return;
      }
      failures = 0;
      returns++;
      behind = true;
      if (state.kind === "saved") {
        refreshNow();
      } else if (isUnsaved() && !converting) {
        void sendNow();
      }
    },
    keepOwn() {
      if (!closed && state.kind === "conflict") {
        const next = keepOwn(state);
        const draft = draftOf(next);
        // Not left to `settle`: that spares what another tab has typed since, and the choice is newer.
        if (draft !== undefined && !drafts.isStored(date, draft.body)) {
          drafts.overwrite(date, draft, draftOf(state));
        }
        settle(next);
        if (isUnsaved()) {
          void sendNow();
        }
      }
    },
    takeTheirs() {
      if (!closed && state.kind === "conflict") {
        drafts.forget(date, state.text);
        show(takeTheirs(state));
      }
    },
    // Unsaved text stays behind as a draft. Not only that: while another tab has the date open, the
    // draft is not sent, and that tab can write over it. Not an ordinary save either: the page may
    // close right after.
    async close(): Promise<void> {
      listeners.clear();
      const last = isUnsaved() ? sendNow(true) : undefined;
      closed = true;
      stopTimer();
      cancelLate?.();
      if (last !== undefined) {
        await inTime(device, last).catch(() => {});
      }
      await lock.release();
    },
  };
}
