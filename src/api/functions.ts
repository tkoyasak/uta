import { createServerFn } from "@tanstack/solid-start";
import { setResponseStatus } from "@tanstack/solid-start/server";
import { env } from "cloudflare:workers";
import * as v from "valibot";
import { dateInTokyo, isEntryDate } from "../lib/date";
import { datesWithEntry, isWithinBodyLimit, readEntry, saveEntry, searchEntries } from "./entries";

const EntryDateSchema = v.pipe(v.string(), v.check(isEntryDate, "Not a date"));
const VersionSchema = v.pipe(v.string(), v.uuid());

const SaveSchema = v.object({
  date: EntryDateSchema,
  body: v.string(),
  version: VersionSchema,
  // No limit: a long time without an answer would end in text that never saves.
  replaces: v.array(VersionSchema),
});
const SearchSchema = v.object({
  text: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  before: v.optional(EntryDateSchema),
});

const today = () => dateInTokyo(new Date());

function refuse(status: number, error: string): never {
  setResponseStatus(status);
  throw new Error(error);
}

// Not `.validator(schema)`: the answer to an input that is not valid would have the status 200, and
// the page reloads only for 400.
const valid =
  <Schema extends v.GenericSchema>(schema: Schema) =>
  (input: v.InferInput<Schema>): v.InferOutput<Schema> => {
    const result = v.safeParse(schema, input);
    return result.success ? result.output : refuse(400, "not valid");
  };

// A tab from before a deploy still calls these, and their names make up their addresses: add to the
// arguments and answers, but rename and drop nothing.
export const fetchEntry = createServerFn({ method: "GET" })
  .validator(valid(v.union([v.literal("today"), EntryDateSchema])))
  .handler(async ({ data: asked }) => {
    const known = today();
    const date = asked === "today" ? known : asked;
    return { date, today: known, ...(await readEntry(env.DB, date)) };
  });

export const storeEntry = createServerFn({ method: "POST" })
  .validator(valid(SaveSchema))
  .handler(({ data: { date, ...save } }) => {
    if (date > today()) {
      return refuse(422, "later than today");
    }
    // Not in the schema: its 400 would make the page reload, and the text would stay unsaved.
    if (!isWithinBodyLimit(save.body)) {
      return refuse(413, "too long");
    }
    return saveEntry(env.DB, date, save);
  });

export const fetchDates = createServerFn({ method: "GET" })
  .validator(valid(v.object({ from: EntryDateSchema, to: EntryDateSchema })))
  .handler(({ data: { from, to } }) => datesWithEntry(env.DB, from, to));

// Not GET: the searched text would end up in logs with the URL.
export const findEntries = createServerFn({ method: "POST" })
  .validator(valid(SearchSchema))
  .handler(({ data: { text, before } }) => searchEntries(env.DB, text, before));
