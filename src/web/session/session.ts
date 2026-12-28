import { dateInTokyo } from "../../lib/date";
import { loadEntry, saveEntry } from "../entries/api";
import type { Deps } from "../entries/deps";
import { draftsIn } from "../entries/draft";
import { openEntry } from "../entries/entry";
import type { Entry, EntryState } from "../entries/entry";
import { watchLeftovers } from "../entries/leftovers";
import { dateAt, pathOf } from "./routes";

/** The entry that the page is on. */
export interface Shown {
  entry: Entry;
  /** The date that was asked for, or "today". */
  target: string;
  state: EntryState;
}

const device: Deps = {
  load: loadEntry,
  save: saveEntry,
  drafts: draftsIn(() => localStorage),
  locks: navigator.locks,
  later(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  newVersion: () => crypto.randomUUID(),
};

/** Events closer than this belong to one return: a tab that is shown fires several. */
const SAME_RETURN = 1000;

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

  function move(target: string) {
    droppedUnkept ||= !current.kept();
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

  let returnedAt = Date.now();
  function away() {
    returnedAt = 0;
  }
  function leave() {
    away();
    current.leave();
  }
  function returned() {
    const now = Date.now();
    if (now - returnedAt > SAME_RETURN) {
      returnedAt = now;
      comeBack();
    }
  }

  open(addressed());
  addEventListener("popstate", () => move(addressed()));
  addEventListener("online", comeBack);
  addEventListener("pagehide", leave);
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) {
      returned();
    }
  });
  // A window next to another one is left without being hidden.
  addEventListener("blur", away);
  addEventListener("focus", returned);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      returned();
    } else {
      leave();
    }
  });

  return {
    /** Whether a reload now would lose no text. */
    kept: () => !droppedUnkept && current.kept(),
    /**
     * Goes to `target`, a date or "today". Whether that opens another entry. `today` is the newest
     * day that the server has named.
     */
    go(target: string, today: string): boolean {
      // The device's clock only decides whether to ask the server again which day it is. A date
      // that the user named stays that date either way.
      const stillToday = today === dateInTokyo(new Date());
      const path = pathOf(stillToday && target === today ? "today" : target);
      if (path !== location.pathname) {
        history.pushState(null, "", path);
      }
      const { state } = current;
      const date = stillToday && target === "today" ? today : target;
      if (state.kind !== "loading" && state.date === date) {
        return false;
      }
      move(target);
      return true;
    },
  };
}

export type Session = ReturnType<typeof startSession>;
