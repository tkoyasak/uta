import { dateInTokyo } from "../../lib/date";
import { loadEntry, saveEntry } from "../entries/api";
import type { Deps } from "../entries/deps";
import { draftsIn } from "../entries/draft";
import { openEntry } from "../entries/entry";
import type { Entry, EntryState } from "../entries/entry";
import { watchLeftovers } from "../entries/leftovers";
import { dateAt, pathOf } from "./routes";

export interface Shown {
  entry: Entry;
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

// Not each event: a tab that is shown fires several.
const SAME_RETURN = 1000;

// The device's clock can end a day, but not name the next one: only the server does.
export const isStillToday = (today: string) => today === dateInTokyo(new Date());

function addressed() {
  const target = dateAt(location.pathname);
  if (target === undefined) {
    history.replaceState(null, "", "/");
  }
  return target ?? "today";
}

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
      // Not compared with the device's date: only the server says which day is today.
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
  // Not only `visibilitychange`: a window next to another one is left without being hidden.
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
    kept: () => !droppedUnkept && current.kept(),
    go(target: string, today: string): boolean {
      const known = isStillToday(today);
      const path = pathOf(known && target === today ? "today" : target);
      if (path !== location.pathname) {
        history.pushState(null, "", path);
      }
      const { state } = current;
      const date = known && target === "today" ? today : target;
      if (state.kind !== "loading" && state.date === date) {
        return false;
      }
      move(target);
      return true;
    },
  };
}

export type Session = ReturnType<typeof startSession>;
