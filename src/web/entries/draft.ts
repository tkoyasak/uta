import * as v from "valibot";
import { isEntryDate } from "../../lib/date";

export interface Draft {
  body: string;
  replaces: Array<string>;
  sent?: string | undefined;
}

export interface Drafts {
  read(date: string): Draft | undefined;
  write(date: string, draft: Draft): boolean;
  remove(date: string, body: string): void;
  dates(): Array<string>;
}

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const lockName = (date: string) => `${PREFIX}${date}`;

const PREFIX = "uta:draft:";

// Drafts outlive a deploy: for another shape, add a format and go on reading this one.
const Stored = v.object({
  format: v.literal(1),
  body: v.string(),
  replaces: v.array(v.string()),
  sent: v.optional(v.string()),
});

function parse(value: string): Draft | undefined {
  try {
    const parsed = v.safeParse(Stored, JSON.parse(value));
    if (!parsed.success) {
      return undefined;
    }
    const { body, replaces, sent } = parsed.output;
    return { body, replaces, sent };
  } catch {
    return undefined;
  }
}

// Not the storage itself: reading `window.localStorage` can throw.
export function draftsIn(storage: () => DraftStorage): Drafts {
  const raw = (date: string) => storage().getItem(PREFIX + date);

  const read = (date: string) => {
    try {
      const value = raw(date);
      return value === null ? undefined : parse(value);
    } catch {
      return undefined;
    }
  };

  return {
    read,
    write(date, draft) {
      try {
        const value = raw(date);
        // Not overwritten: a newer version of the app may have written it.
        if (value !== null && parse(value) === undefined) {
          return false;
        }
        storage().setItem(PREFIX + date, JSON.stringify({ format: 1, ...draft }));
        return true;
      } catch {
        return false;
      }
    },
    remove(date, body) {
      try {
        // Not without a look: another tab may have typed since.
        if (read(date)?.body === body) {
          storage().removeItem(PREFIX + date);
        }
      } catch {
        // Not reported: the draft stays and is saved again, which changes nothing on the server.
      }
    },
    dates() {
      try {
        const store = storage();
        return Array.from({ length: store.length }, (_, index) => store.key(index) ?? "")
          .filter((key) => key.startsWith(PREFIX))
          .map((key) => key.slice(PREFIX.length))
          .filter((date) => isEntryDate(date) && read(date) !== undefined)
          .toSorted();
      } catch {
        return [];
      }
    },
  };
}
