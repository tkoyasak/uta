import { array, literal, object, optional, safeParse, string } from "valibot";
import { isEntryDate } from "../../shared/date";

/** The copy of unsaved text that the device keeps for one date. */
export interface Draft {
  body: string;
  /** Every version that `body` is known to build on. */
  replaces: Array<string>;
  /** The version under which exactly this body was sent, if it was. */
  sent?: string | undefined;
}

export interface Drafts {
  /** `undefined` if there is none that this version of the app can read. */
  read(date: string): Draft | undefined;
  /** Whether the draft is now stored. */
  write(date: string, draft: Draft): boolean;
  /** Removes the draft of `date` only if it still holds `body`: another tab may have typed since. */
  remove(date: string, body: string): void;
  /** The dates that have a readable draft. */
  dates(): Array<string>;
}

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** The part of `navigator.locks` that keeps two users of one draft apart. */
export interface Locks {
  request<T>(
    name: string,
    options: { mode: "shared" | "exclusive"; ifAvailable?: boolean },
    held: (lock: object | null) => Promise<T>,
  ): Promise<T>;
}

/** An open editor holds this lock shared, and saving a leftover draft takes it exclusively. */
export const lockName = (date: string) => `${PREFIX}${date}`;

const PREFIX = "uta:draft:";

const Stored = object({
  format: literal(1),
  body: string(),
  replaces: array(string()),
  sent: optional(string()),
});

function parse(value: string): Draft | undefined {
  try {
    const parsed = safeParse(Stored, JSON.parse(value));
    if (!parsed.success) {
      return undefined;
    }
    const { body, replaces, sent } = parsed.output;
    return { body, replaces, sent };
  } catch {
    return undefined;
  }
}

/** `storage` is a function because reading `window.localStorage` itself can throw. */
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
        // A newer version of the app may have written it, so it is not ours to overwrite.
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
        if (read(date)?.body === body) {
          storage().removeItem(PREFIX + date);
        }
      } catch {
        // The draft stays and is saved again, which changes nothing on the server.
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
