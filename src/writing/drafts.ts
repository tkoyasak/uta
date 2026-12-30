import * as v from "valibot";
import { isDate } from "../shared/date";
import { lastVersionOf } from "./state";
import type { Draft } from "./state";

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export interface Drafts {
  read(date: string): Draft | undefined;
  dates(): Array<string>;
  // In place of whatever is there: the text typed last wins. `previous` is what the same page wrote
  // before.
  overwrite(date: string, draft: Draft, previous?: Draft): void;
  // Only if nobody has typed another text since.
  update(date: string, draft: Draft, previous?: Draft): void;
  // Only if it is still this text. After the answer to a save, only if that was its last one: another
  // tab can have gone back to this text after it sent a newer one.
  forget(date: string, body: string, lastVersion?: string | null): void;
  // Whether the text would survive the page.
  isStored(date: string, body: string): boolean;
  // Whether all of them would.
  areAllStored(): boolean;
}

const PREFIX = "uta:draft:";

// Drafts outlive a deploy: for another shape, add a format and go on reading this one.
const StoredDraftSchema = v.object({
  format: v.literal(1),
  body: v.string(),
  replaces: v.array(v.string()),
  sent: v.optional(v.string()),
});

function parse(value: string): Draft | undefined {
  try {
    const { body, replaces, sent } = v.parse(StoredDraftSchema, JSON.parse(value));
    return { body, replaces, sent };
  } catch {
    return undefined;
  }
}

const isDone = (found: Draft | undefined, body: string, lastVersion?: string | null) =>
  found?.body === body && (lastVersion === undefined || lastVersion === lastVersionOf(found));

// Not the storage itself: reading `window.localStorage` can throw.
export function draftsIn(storage: () => DraftStorage): Drafts {
  // For a device whose storage is full or closed. These last as long as the page.
  const memory = new Map<string, Draft>();

  function attempt<T>(run: (store: DraftStorage) => T): T | undefined {
    try {
      return run(storage());
    } catch {
      return undefined;
    }
  }

  const stored = (date: string) =>
    attempt((store) => {
      const value = store.getItem(PREFIX + date);
      return value === null ? undefined : parse(value);
    });

  const drafts: Drafts = {
    read: (date) => memory.get(date) ?? stored(date),
    dates() {
      const keys =
        attempt((store) =>
          Array.from({ length: store.length }, (_, index) => store.key(index) ?? ""),
        ) ?? [];
      const dates = keys
        .filter((key) => key.startsWith(PREFIX))
        .map((key) => key.slice(PREFIX.length))
        .filter((date) => isDate(date) && stored(date) !== undefined);
      return [...new Set([...dates, ...memory.keys()])].toSorted();
    },
    overwrite(date, draft, previous) {
      const isWritten = attempt((store) => {
        const value = store.getItem(PREFIX + date);
        // Not overwritten: a newer version of the app may have written it.
        if (value !== null && parse(value) === undefined) {
          return false;
        }
        store.setItem(PREFIX + date, JSON.stringify({ format: 1, ...draft }));
        return true;
      });
      if (isWritten === true) {
        memory.delete(date);
        return;
      }
      // Not left there: it would later come back as if it were the newest text.
      if (previous !== undefined) {
        drafts.forget(date, previous.body);
      }
      memory.set(date, draft);
    },
    update(date, draft, previous) {
      const found = drafts.read(date);
      if (found !== undefined && found.body !== draft.body) {
        return;
      }
      // Another tab may have written the same body, and know of saves that this one does not. As a
      // new save, the draft then comes after all of them. Theirs last: the answer to a save of this
      // tab does not settle them.
      const known = new Set([...draft.replaces, ...(previous?.replaces ?? [])]);
      const others = found?.replaces.filter((version) => !known.has(version)) ?? [];
      const { body, replaces } = draft;
      drafts.overwrite(
        date,
        others.length > 0 ? { body, replaces: [...replaces, ...others] } : draft,
        draft,
      );
    },
    forget(date, body, lastVersion) {
      if (isDone(memory.get(date), body, lastVersion)) {
        memory.delete(date);
      }
      if (isDone(stored(date), body, lastVersion)) {
        attempt((store) => store.removeItem(PREFIX + date));
      }
    },
    isStored: (date, body) => !memory.has(date) && stored(date)?.body === body,
    areAllStored: () => memory.size === 0,
  };
  return drafts;
}
