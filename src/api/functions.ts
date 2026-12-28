import { getRequestEvent, respond } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";
import * as v from "valibot";
import { dateInTokyo, isEntryDate } from "../lib/date";
import { datesWithEntry, isWithinBodyLimit, readEntry, saveEntry, searchEntries } from "./entries";
import type { Save } from "./entries";

const EntryDateSchema = v.pipe(v.string(), v.check(isEntryDate, "Not a date"));
const VersionSchema = v.pipe(v.string(), v.uuid());

const SaveSchema = v.object({
  body: v.string(),
  version: VersionSchema,
  // No limit: a long time without an answer would end in text that never saves.
  replaces: v.array(VersionSchema),
});
const TextSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(200));

declare module "@solidjs/web" {
  interface RequestEvent {
    env?: Env;
  }
}

const today = () => dateInTokyo(new Date());

function database(): D1Database {
  const env = getRequestEvent()?.env;
  if (env === undefined) {
    throw new Error("Called outside of a request to the Worker");
  }
  return env.DB;
}

function refuse(status: number, error: string): never {
  // Not an `Error`: its answer would be 500, and the page reloads only for 400.
  // oxlint-disable-next-line typescript/only-throw-error
  throw respond({ error }, { status });
}

// Not left to the types: they end at the compiler, and a request can hold anything.
function valid<Schema extends v.GenericSchema>(
  schema: Schema,
  input: unknown,
): v.InferOutput<Schema> {
  const result = v.safeParse(schema, input);
  return result.success ? result.output : refuse(400, "not valid");
}

// A tab from before a deploy still calls these. Their names and the path of this file make up their
// addresses: add to the arguments and answers, but rename, move and drop nothing.
export const fetchEntry = GET(async (asked: string) => {
  "use server";
  const known = today();
  const wanted = valid(v.union([v.literal("today"), EntryDateSchema]), asked);
  const date = wanted === "today" ? known : wanted;
  return { date, today: known, ...(await readEntry(database(), date)) };
});

export async function storeEntry(date: string, save: Save) {
  "use server";
  const day = valid(EntryDateSchema, date);
  const sent = valid(SaveSchema, save);
  if (day > today()) {
    return refuse(422, "later than today");
  }
  // Not in the schema: its 400 would make the page reload, and the text would stay unsaved.
  if (!isWithinBodyLimit(sent.body)) {
    return refuse(413, "too long");
  }
  return saveEntry(database(), day, sent);
}

export const fetchDates = GET(async (from: string, to: string) => {
  "use server";
  return datesWithEntry(database(), valid(EntryDateSchema, from), valid(EntryDateSchema, to));
});

// Not GET: the searched text would end up in logs with the URL.
export async function findEntries(text: string, before?: string) {
  "use server";
  return searchEntries(
    database(),
    valid(TextSchema, text),
    valid(v.optional(EntryDateSchema), before),
  );
}
