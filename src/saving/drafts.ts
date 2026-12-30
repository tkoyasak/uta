import * as v from "valibot";
import { isDate } from "../shared/date";
import { includes, TextSchema } from "../shared/text";
import type { Text, Version } from "../shared/text";

const PREFIX = "uta:draft:";

const DraftSchema = v.object({
  ...TextSchema.entries,
  date: v.pipe(v.string(), v.check(isDate)),
  writtenAt: v.number(),
});
type Draft = v.InferOutput<typeof DraftSchema>;

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function parse(value: string): Draft | undefined {
  try {
    return v.parse(DraftSchema, JSON.parse(value));
  } catch {
    return undefined;
  }
}

export interface Drafts {
  dates(): Array<string>;
  newestFirst(date: string): Array<Text>;
  add(date: string, text: Text): void;
  removeIncluded(date: string, version: Version): void;
  areAllStored(): boolean;
}

// Not one key for each date: a tab could then write over what another one has typed, or remove it. Here a
// draft has a key of its own and never changes, so that removing one takes away nothing else.
export function createDrafts(
  // Not the storage itself: a browser that blocks it throws as soon as it is read.
  storage: () => DraftStorage,
  now: () => number,
  newId: () => string,
): Drafts {
  const unstored = new Map<string, Draft>();

  function attempt<T>(run: (store: DraftStorage) => T, otherwise: T): T {
    try {
      return run(storage());
    } catch {
      return otherwise;
    }
  }

  function read(): Array<[key: string, draft: Draft]> {
    const stored = attempt((store) => {
      const keys = Array.from({ length: store.length }, (_, index) => store.key(index) ?? "");
      return keys.flatMap((key): Array<[string, Draft]> => {
        const draft = key.startsWith(PREFIX) ? parse(store.getItem(key) ?? "") : undefined;
        return draft === undefined ? [] : [[key, draft]];
      });
    }, []);
    return [...stored, ...unstored];
  }

  const keysOfIncluded = (date: string, version: Version) =>
    read()
      .filter(([, draft]) => draft.date === date && includes(version, draft.version))
      .map(([key]) => key);

  function remove(key: string) {
    unstored.delete(key);
    attempt((store) => store.removeItem(key), undefined);
  }

  return {
    dates: () => [...new Set(read().map(([, { date }]) => date))].toSorted(),
    newestFirst: (date) =>
      read()
        .map(([, draft]) => draft)
        .filter((draft) => draft.date === date)
        .toSorted((one, other) => other.writtenAt - one.writtenAt),
    add(date, { body, version }) {
      const older = keysOfIncluded(date, version);
      const key = PREFIX + newId();
      const draft = { date, body, version, writtenAt: now() };
      const isStored = attempt((store) => {
        store.setItem(key, JSON.stringify(draft));
        return true;
      }, false);
      if (isStored) {
        // Not before the new one is there: the page can end between the two.
        older.forEach(remove);
      } else {
        // Not those in the storage: if the page ends now, an older text is better than none.
        older.forEach((each) => unstored.delete(each));
        unstored.set(key, draft);
      }
    },
    removeIncluded: (date, version) => keysOfIncluded(date, version).forEach(remove),
    areAllStored: () => unstored.size === 0,
  };
}
