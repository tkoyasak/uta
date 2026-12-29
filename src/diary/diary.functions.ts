import { createServerFn } from "@tanstack/solid-start";
import { setResponseStatus } from "@tanstack/solid-start/server";
import { env } from "cloudflare:workers";
import * as v from "valibot";
import { dateInTokyo, isDate } from "./date";
import { datesWithText, isTooLong, readEntry, searchEntries, writeEntry } from "./diary.server";

const DateSchema = v.pipe(v.string(), v.check(isDate, "Not a date"));
const VersionSchema = v.pipe(v.string(), v.uuid());

const todayInTokyo = () => dateInTokyo(new Date());

function failWith(status: number, reason: string): never {
  setResponseStatus(status);
  throw new Error(reason);
}

// Not `.validator(schema)`: the answer to invalid input would have the status 200, and a page from
// before a deploy could not tell that it is outdated.
const valid =
  <Schema extends v.GenericSchema>(schema: Schema) =>
  (input: v.InferInput<Schema>): v.InferOutput<Schema> => {
    const result = v.safeParse(schema, input);
    return result.success ? result.output : failWith(400, "Not valid");
  };

export const fetchEntry = createServerFn({ method: "GET" })
  .validator(valid(v.object({ date: v.union([v.literal("today"), DateSchema]) })))
  .handler(async ({ data }) => {
    const today = todayInTokyo();
    const date = data.date === "today" ? today : data.date;
    return { date, today, ...(await readEntry(env.DB, date)) };
  });

export const saveEntry = createServerFn({ method: "POST" })
  .validator(
    valid(
      v.object({
        date: DateSchema,
        body: v.string(),
        version: VersionSchema,
        // No limit: a long time without an answer would end in text that never saves.
        replaces: v.array(VersionSchema),
      }),
    ),
  )
  .handler(({ data }) => {
    if (data.date > todayInTokyo()) {
      return failWith(422, "Later than today");
    }
    // Not in the schema: its 400 would make the page reload, and the text would stay unsaved.
    if (isTooLong(data.body)) {
      return failWith(413, "Too long");
    }
    return writeEntry(env.DB, data);
  });

export const fetchDates = createServerFn({ method: "GET" })
  .validator(valid(v.object({ from: DateSchema, to: DateSchema })))
  .handler(({ data }) => datesWithText(env.DB, data));

// Not GET: the searched text would end up in logs with the URL.
export const findEntries = createServerFn({ method: "POST" })
  .validator(
    valid(
      v.object({
        text: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
        before: v.optional(DateSchema),
      }),
    ),
  )
  .handler(({ data }) => searchEntries(env.DB, data));
