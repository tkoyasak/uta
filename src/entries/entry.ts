import type { LoadedEntry, Refusal, Save, loadEntry, saveEntry } from "./api";
import { lockName } from "./draft";
import type { Draft, Drafts, Locks } from "./draft";

export type EntryState =
  | { kind: "loading"; failed: boolean }
  | {
      kind: "open";
      date: string;
      today: string;
      body: string;
      /** Text could not be saved for 30 seconds. */
      late: boolean;
    }
  | { kind: "conflict"; date: string; today: string; body: string; serverBody: string };

export interface Entry {
  /** An immutable snapshot, replaced on every change. */
  readonly state: EntryState;
  subscribe(listener: () => void): () => void;
  /** Whether a reload now would lose no text. Not in the state: another tab can change the draft. */
  kept(): boolean;
  /** Ignored while loading. */
  edit(body: string): void;
  /** While `true`, no save starts and nothing from the server changes the state. */
  compose(active: boolean): void;
  /** The page is hidden or closing. */
  leave(): void;
  /** The page is in front again, or the device is online again. */
  comeBack(): void;
  /** Conflict: keep this text. */
  replaceServer(): void;
  /** Conflict: drop this text. */
  loadServer(): void;
  /** The user goes to another date. */
  close(): void;
}

export interface Deps {
  load: typeof loadEntry;
  save: typeof saveEntry;
  drafts: Drafts;
  locks: Locks;
  /** Runs `run` after `ms`, unless the returned function is called first. */
  later(ms: number, run: () => void): () => void;
  newVersion(): string;
}

const TYPING_PAUSE = 1000;
const LATE_AFTER = 30_000;
const LOCK_WAIT = 3000;
export const REQUEST_TIMEOUT = 10_000;
export const retryDelay = (failures: number) => Math.min(1000 * 2 ** (failures - 1), 8000);

const asStored = (body: string) => (body.trim() === "" ? "" : body);

/** Whether the server's `stored` body is what saving `body` leaves there. */
export const isStoredAs = (stored: string, body: string) => asStored(stored) === asStored(body);

/** Whether the server holds the text of `save`, or held it until somebody built on it. */
export const reached = (save: Save, refusal: Refusal | undefined) =>
  refusal === undefined || refusal.builtUpon || isStoredAs(refusal.body, save.body);

const versions = (version: string | null) => (version === null ? [] : [version]);

/** Whether the server's `version` came after every save that `draft` knows of. */
const isLater = ({ replaces }: Draft, version: string | null) =>
  version !== null && !replaces.includes(version);

/** Whether no save that `draft` knows of can still replace the server's `version`. */
const nothingOnTheWay = (draft: Draft, version: string | null) =>
  (draft.replaces.at(-1) ?? null) === version || isLater(draft, version);

/**
 * Removes the draft of a body that reached the server, which now holds `server`. It stays if the
 * user went back to this body after sending other text, and that text is there or on the way.
 */
export function removeSaved(
  drafts: Drafts,
  date: string,
  body: string,
  server: { body: string; version: string },
) {
  const draft = drafts.read(date);
  const isDone = isStoredAs(server.body, body) ? nothingOnTheWay : isLater;
  if (draft !== undefined && isDone(draft, server.version)) {
    drafts.remove(date, body);
  }
}

interface Opened {
  date: string;
  today: string;
  body: string;
  /** The last body that the server confirmed. Unknown for a draft of an earlier page. */
  saved: string | undefined;
  replaces: Array<string>;
  /** The newest save without an answer. */
  sent: Save | undefined;
  /** The entry that refused a save. Set while there is a conflict. */
  refusedBy: Refusal | undefined;
}

const draftOf = ({ body, replaces, sent }: Opened): Draft => ({
  body,
  replaces,
  sent: sent?.body === body ? sent.version : undefined,
});

const isUnsaved = ({ sent, body, saved }: Opened) => sent !== undefined || body !== saved;

export function openEntry(target: string, deps: Deps): Entry {
  let entry: Opened | undefined;
  /** The date whose lock was asked for. "today" must not move to another one after that. */
  let lockedDate: string | undefined;
  let locked: Promise<void> | undefined;
  const unlock = Promise.withResolvers<void>();
  let closed = false;
  let composing = false;
  let afterComposing: (() => void) | undefined;
  let loadFailed = false;
  let late = false;
  let failures = 0;
  // Counts edits, saves, returns to the page and texts taken from the server: the answer to a load
  // that was asked before one of them is out of date.
  let changes = 0;
  /** The page has come back to the front, and has not shown the server's body since. */
  let behind = false;
  let cancelTimer: (() => void) | undefined;
  let cancelLate: (() => void) | undefined;
  let state: EntryState = { kind: "loading", failed: false };
  const listeners = new Set<() => void>();

  function snapshot(): EntryState {
    if (entry === undefined) {
      return { kind: "loading", failed: loadFailed };
    }
    const { date, today, body, refusedBy } = entry;
    return refusedBy === undefined
      ? { kind: "open", date, today, body, late }
      : { kind: "conflict", date, today, body, serverBody: refusedBy.body };
  }

  function publish() {
    const next = snapshot();
    const before = new Map<string, unknown>(Object.entries(state));
    if (Object.entries(next).every(([key, value]) => before.get(key) === value)) {
      return;
    }
    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  function stopTimer() {
    cancelTimer?.();
    cancelTimer = undefined;
  }

  function schedule(ms: number) {
    stopTimer();
    cancelTimer = deps.later(ms, () => {
      cancelTimer = undefined;
      if (entry === undefined) {
        loadFailed = true;
        load();
        publish();
      } else if (!composing) {
        if (isUnsaved(entry)) {
          send(entry);
        } else {
          refresh(entry);
        }
      }
    });
  }

  function stopLate() {
    cancelLate?.();
    cancelLate = undefined;
    late = false;
  }

  function lock(date: string) {
    lockedDate = date;
    locked ??= new Promise((granted) => {
      // A tab that iOS suspends can hold the lock for good. Opening without it risks a conflict, not text.
      deps.later(LOCK_WAIT, granted);
      deps.locks
        .request(lockName(date), { mode: "shared" }, () => {
          granted();
          return unlock.promise;
        })
        .catch(granted);
    });
    return locked;
  }

  async function attemptLoad(isOutdated: () => boolean): Promise<void> {
    const drafted = deps.drafts.dates();
    const answer = await deps.load(lockedDate ?? target);
    if (isOutdated() || (lockedDate ?? answer.date) !== answer.date) {
      return;
    }
    await lock(answer.date);
    if (isOutdated()) {
      return;
    }
    // A draft that is gone was saved while the answer was on its way, which may make it older.
    if (drafted.includes(answer.date) && deps.drafts.read(answer.date) === undefined) {
      return attemptLoad(isOutdated);
    }
    open(answer);
  }

  function load() {
    const from = changes;
    const isOutdated = () => closed || entry !== undefined || from !== changes;
    schedule(REQUEST_TIMEOUT);
    void attemptLoad(isOutdated).catch(() => {
      if (!isOutdated()) {
        loadFailed = true;
        schedule(retryDelay(++failures));
        publish();
      }
    });
  }

  function open({ date, today, body, version }: LoadedEntry) {
    stopTimer();
    failures = 0;
    behind = false;
    const fromServer = {
      date,
      today,
      body,
      saved: body,
      replaces: versions(version),
      sent: undefined,
      refusedBy: undefined,
    };
    const draft = deps.drafts.read(date);
    if (draft !== undefined && !(isStoredAs(body, draft.body) && nothingOnTheWay(draft, version))) {
      const { body: typed, replaces, sent: as } = draft;
      const sent = as === undefined ? undefined : { body: typed, version: as, replaces };
      entry = { ...fromServer, body: typed, saved: undefined, replaces, sent };
      send(entry);
    } else {
      entry = fromServer;
      if (draft !== undefined) {
        deps.drafts.remove(date, draft.body);
      }
    }
    publish();
  }

  /** Notes a new save in the draft, unless another tab typed something else later. */
  function note(current: Opened) {
    const own = draftOf(current);
    const { body, replaces } = own;
    const draft = deps.drafts.read(current.date);
    if (draft === undefined || draft.body === body) {
      // Another tab may have written the same body and know of saves that this one does not.
      const known = new Set([...(draft?.replaces ?? []), ...replaces]);
      deps.drafts.write(
        current.date,
        known.size === replaces.length ? own : { body, replaces: [...known] },
      );
    }
  }

  /** The save for the text as it is now, noted in the draft before anything is sent. */
  function prepare(current: Opened): Save {
    let save = current.sent;
    if (save?.body !== current.body) {
      save = { body: current.body, version: deps.newVersion(), replaces: current.replaces };
      current.sent = save;
      current.replaces = [...save.replaces, save.version];
    }
    changes++;
    note(current);
    return save;
  }

  function send(current: Opened, leaving = false) {
    const save = prepare(current);
    cancelLate ??= deps.later(LATE_AFTER, () => {
      late = true;
      publish();
    });
    schedule(REQUEST_TIMEOUT);
    deps.save(current.date, save, { leaving }).then(
      (refusal) => answered(current, save, refusal),
      () => {
        if (!closed && current.sent?.version === save.version) {
          schedule(retryDelay(++failures));
        }
      },
    );
  }

  /** Shows the server's entry, with nothing unsaved. */
  function take(current: Opened, { body, version }: { body: string; version: string | null }) {
    current.body = current.saved = body;
    current.replaces = versions(version);
    current.sent = undefined;
    current.refusedBy = undefined;
    changes++;
  }

  function confirmed(current: Opened, { body, version }: { body: string; version: string }) {
    current.saved = body;
    current.replaces = [version];
    current.sent = undefined;
    failures = 0;
    stopLate();
    if (current.body === body) {
      stopTimer();
      removeSaved(deps.drafts, current.date, body, { body, version });
    } else {
      if ((deps.drafts.read(current.date)?.body ?? current.body) === current.body) {
        deps.drafts.write(current.date, draftOf(current));
      }
      schedule(TYPING_PAUSE);
    }
  }

  function answered(current: Opened, save: Save, refusal: Refusal | undefined) {
    // Only the newest save counts. An older one is refused because a newer one arrived first, and a
    // late reply may name a version that `replaces` no longer holds.
    if (closed || current.sent?.version !== save.version) {
      return;
    }
    const overtaken = refusal?.builtUpon === true && current.body === save.body;
    if (refusal === undefined) {
      confirmed(current, save);
    } else if (isStoredAs(refusal.body, current.body)) {
      confirmed(current, { body: current.body, version: refusal.version });
    } else if (
      !overtaken &&
      current.saved !== undefined &&
      isStoredAs(refusal.body, current.saved)
    ) {
      // A new version of the text that was loaded: the user has nothing to decide.
      current.replaces = [...current.replaces, refusal.version];
      current.sent = undefined;
      if (composing) {
        stopTimer();
      } else {
        send(current);
      }
    } else if (composing) {
      afterComposing = () => answered(current, save, refusal);
    } else if (overtaken) {
      removeSaved(deps.drafts, current.date, save.body, refusal);
      take(current, refusal);
      failures = 0;
      stopTimer();
      stopLate();
    } else {
      current.refusedBy = refusal;
      current.sent = undefined;
      stopTimer();
      stopLate();
    }
    catchUp(current);
    publish();
  }

  function catchUp(current: Opened) {
    if (behind && current.refusedBy === undefined && !isUnsaved(current)) {
      refresh(current);
    }
  }

  function refresh(current: Opened) {
    const from = changes;
    schedule(REQUEST_TIMEOUT);
    deps.load(current.date).then(
      (answer) => show(current, answer, from),
      () => {
        if (!closed && from === changes) {
          schedule(retryDelay(++failures));
        }
      },
    );
  }

  function show(current: Opened, answer: LoadedEntry, from: number) {
    if (closed || from !== changes) {
      return;
    }
    if (composing) {
      afterComposing = () => show(current, answer, from);
      return;
    }
    behind = false;
    failures = 0;
    stopTimer();
    current.today = answer.today;
    // Not by body: the server stores a blank one as empty, and the editor keeps what was typed.
    if (answer.version !== (current.replaces.at(-1) ?? null)) {
      take(current, answer);
    }
    publish();
  }

  load();

  return {
    get state() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    kept: () =>
      entry === undefined ||
      (entry.refusedBy === undefined && !isUnsaved(entry)) ||
      deps.drafts.read(entry.date)?.body === entry.body,
    edit(body) {
      if (closed || entry === undefined || body === entry.body) {
        return;
      }
      const previous = entry.body;
      entry.body = body;
      changes++;
      if (entry.refusedBy === undefined && !isUnsaved(entry)) {
        stopTimer();
        stopLate();
        // Writing this body first would end a draft that another tab typed.
        deps.drafts.remove(entry.date, previous);
        catchUp(entry);
      } else {
        if (!deps.drafts.write(entry.date, draftOf(entry))) {
          // An older draft would later come back as if it were the newest text.
          deps.drafts.remove(entry.date, previous);
        }
        if (entry.refusedBy === undefined && entry.sent === undefined) {
          schedule(TYPING_PAUSE);
        }
      }
      publish();
    },
    compose(active) {
      composing = active;
      if (active || closed) {
        return;
      }
      const waiting = afterComposing;
      afterComposing = undefined;
      waiting?.();
      // A timer that ran out during the conversion did nothing.
      if (entry === undefined || entry.refusedBy !== undefined || cancelTimer !== undefined) {
        return;
      }
      if (isUnsaved(entry)) {
        schedule(TYPING_PAUSE);
      } else {
        catchUp(entry);
      }
    },
    leave() {
      if (!closed && entry !== undefined && entry.refusedBy === undefined && isUnsaved(entry)) {
        send(entry, true);
        publish();
      }
    },
    comeBack() {
      if (closed) {
        return;
      }
      failures = 0;
      changes++;
      behind = true;
      if (entry === undefined) {
        load();
        return;
      }
      catchUp(entry);
      if (entry.refusedBy === undefined && isUnsaved(entry) && !composing) {
        send(entry);
        publish();
      }
    },
    replaceServer() {
      if (closed || entry?.refusedBy === undefined) {
        return;
      }
      const { body, version } = entry.refusedBy;
      entry.refusedBy = undefined;
      entry.saved = body;
      entry.replaces = [...entry.replaces, version];
      if (isUnsaved(entry)) {
        send(entry);
      } else {
        deps.drafts.remove(entry.date, body);
      }
      publish();
    },
    loadServer() {
      if (closed || entry?.refusedBy === undefined) {
        return;
      }
      deps.drafts.remove(entry.date, entry.body);
      take(entry, entry.refusedBy);
      catchUp(entry);
      publish();
    },
    close() {
      if (closed) {
        return;
      }
      closed = true;
      stopTimer();
      stopLate();
      listeners.clear();
      if (entry === undefined || entry.refusedBy !== undefined || !isUnsaved(entry)) {
        unlock.resolve();
        return;
      }
      // The lock is kept until the answer, so that the draft is not saved from two places at once.
      const { date } = entry;
      const save = prepare(entry);
      const onlyHere = deps.drafts.read(date)?.body !== save.body;
      let holding = true;
      const release = () => {
        holding = false;
        cancelRelease();
        unlock.resolve();
      };
      const cancelRelease = deps.later(REQUEST_TIMEOUT, release);
      const deliver = (attempt: number) => {
        // The tab may close right after the user went to another date.
        deps.save(date, save, { leaving: true }).then(
          (refusal) => {
            if (holding && reached(save, refusal)) {
              removeSaved(deps.drafts, date, save.body, refusal ?? save);
            }
            release();
          },
          () => {
            // A draft is saved later. Without one, nothing else would keep the text.
            if (onlyHere) {
              deps.later(retryDelay(attempt), () => deliver(attempt + 1));
            } else {
              release();
            }
          },
        );
      };
      deliver(1);
    },
  };
}
