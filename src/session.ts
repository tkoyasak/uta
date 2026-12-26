import { dateInTokyo } from "../shared/date";
import { loadEntry, saveEntry } from "./entries/api";
import { draftsIn } from "./entries/draft";
import type { Locks } from "./entries/draft";
import { openEntry } from "./entries/entry";
import type { Deps, Entry, EntryState } from "./entries/entry";
import { watchLeftovers } from "./entries/leftovers";
import { dateAt, pathOf } from "./routes";

/** The entry that the page is on. */
export interface Shown {
  entry: Entry;
  /** The date that was asked for, or "today". */
  target: string;
  state: EntryState;
}

const locks: Locks =
  "locks" in navigator
    ? { request: (name, options, held) => navigator.locks.request(name, options, held) }
    : // Nothing can then tell whether another tab has a date open, so its draft waits for the page
      // that opens the date.
      { request: (_name, { mode }, held) => held(mode === "shared" ? {} : null) };

const device: Deps = {
  load: loadEntry,
  save: saveEntry,
  drafts: draftsIn(() => localStorage),
  locks,
  later(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  newVersion: () => crypto.randomUUID(),
};

function addressed() {
  const target = dateAt(location.pathname);
  if (target === undefined) {
    history.replaceState(null, "", "/");
  }
  return target ?? "today";
}

/** Keeps the entry that the address names open, for as long as the page lives. */
export function startSession(
  show: (shown: Shown) => void,
  report: (conflicts: Array<string>) => void,
) {
  const saveLeftovers = watchLeftovers(device, report);
  let current: Entry;
  let opened = false;
  let droppedUnkept = false;

  function open(target: string) {
    const entry = openEntry(target, device);
    current = entry;
    const update = () => {
      const { state } = entry;
      // Only the server says which day is today, so only its answer tells that a date is later.
      if (state.kind !== "loading" && state.date > state.today) {
        history.replaceState(null, "", "/");
        move("today");
        return;
      }
      show({ entry, target, state });
      if (!opened && state.kind !== "loading") {
        opened = true;
        saveLeftovers();
      }
    };
    entry.subscribe(update);
    update();
  }

  const kept = () => current.state.kind === "loading" || current.state.kept;

  function move(target: string) {
    droppedUnkept ||= !kept();
    current.close();
    saveLeftovers();
    open(target);
  }

  function comeBack() {
    current.comeBack();
    if (opened) {
      saveLeftovers();
    }
  }

  open(addressed());
  addEventListener("popstate", () => move(addressed()));
  addEventListener("online", comeBack);
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) {
      comeBack();
    }
  });
  addEventListener("pagehide", () => current.leave());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      comeBack();
    } else {
      current.leave();
    }
  });

  return {
    /** Whether a reload now would lose no text. */
    kept: () => !droppedUnkept && kept(),
    /** Goes to `date`. Whether that opens another entry. */
    go(date: string, today: string): boolean {
      const target = date === today ? "today" : date;
      if (pathOf(target) !== location.pathname) {
        history.pushState(null, "", pathOf(target));
      }
      const { state } = current;
      // The device's clock only decides whether to ask the server again which day it is.
      const newDay = target === "today" && date !== dateInTokyo(new Date());
      if (!newDay && state.kind !== "loading" && state.date === date) {
        return false;
      }
      move(target);
      return true;
    },
  };
}

export type Session = ReturnType<typeof startSession>;
