import { createWriting } from "./writing";
import type { Device, Writing } from "./writing";

export type View = ReturnType<ReturnType<typeof createDesk>["view"]>;

// Not only the date that is open: each closed one with a draft on the device is still to be saved.
export function createDesk(device: Device, date: string, changed: () => void) {
  const { drafts } = device;
  const closed = new Map<string, Writing>();
  let current = start(date);

  function start(on: string): Writing {
    return createWriting(on, device, () => {
      if (on !== current.date) {
        endSaved();
      }
      changed();
    });
  }

  function endSaved() {
    const unsaved = drafts.dates();
    for (const on of closed.keys()) {
      if (!unsaved.includes(on)) {
        end(on);
      }
    }
  }

  function end(on: string) {
    closed.get(on)?.end();
    closed.delete(on);
  }

  function startUnsaved() {
    for (const on of drafts.dates()) {
      if (on !== current.date && !closed.has(on)) {
        const writing = start(on);
        closed.set(on, writing);
        void writing.sync();
      }
    }
  }

  return {
    // Not after a save: what was typed so far is in the drafts, and is saved from there.
    go(next: string) {
      current.end();
      end(next);
      current = start(next);
      startUnsaved();
      void current.sync();
    },
    sync() {
      for (const writing of [current, ...closed.values()]) {
        void writing.sync();
      }
      startUnsaved();
    },
    leave() {
      for (const writing of [current, ...closed.values()]) {
        writing.leave();
      }
    },
    mayEnd: () => drafts.areAllStored(),
    view: () => ({
      writing: current,
      date: current.date,
      ...current.view(),
      // Not only of the open date: a closed one has no other place to say it.
      isLate: [current, ...closed.values()].some((writing) => writing.view().isLate),
      conflicts: [...closed.values()].flatMap((writing) =>
        writing.view().state === "conflict" ? [writing.date] : [],
      ),
    }),
  };
}
