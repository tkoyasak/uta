import { vValidator } from "@hono/valibot-validator";
import { Hono } from "hono";
import { defineMiddleware } from "hono/handler";
import * as v from "valibot";
import { dateInTokyo, isEntryDate } from "../lib/date";
import { datesWithEntry, isWithinBodyLimit, readEntry, saveEntry, searchEntries } from "./entries";

const EntryDateSchema = v.pipe(v.string(), v.check(isEntryDate, "Not a date"));
const VersionSchema = v.pipe(v.string(), v.uuid());

const SaveSchema = v.object({
  body: v.string(),
  version: VersionSchema,
  replaces: v.array(VersionSchema),
});
const SearchSchema = v.object({
  text: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  before: v.optional(EntryDateSchema),
});

/** Keeps every answer out of the browser's cache, an error too: they hold the diary. */
const noStore = defineMiddleware(async (c, next) => {
  c.header("cache-control", "no-store");
  await next();
});

/** Refuses a request that another website made the browser send. */
const ownPageOnly = defineMiddleware(async (c, next) => {
  // A browser sets this header itself, so a page on another website cannot leave it out or change it.
  if (c.req.header("sec-fetch-site") !== "same-origin") {
    return c.text("Only Uta's own page may use this API", 403);
  }
  await next();
});

interface Clock {
  Variables: {
    /** The date in Tokyo at the moment of the call. */
    today: () => string;
  };
}

/** Gives every handler `c.var.today()`, by the clock `now`. */
export const clock = (now: () => Date) =>
  defineMiddleware<Clock>(async (c, next) => {
    c.set("today", () => dateInTokyo(now()));
    await next();
  });

/** The API without a clock. Whoever serves it puts `clock` in front, so that tests can fix the day. */
export const app = new Hono<{ Bindings: Env } & Clock>()
  .basePath("/api")
  .use(noStore, ownPageOnly)
  .get(
    "/entries/:date",
    vValidator("param", v.object({ date: v.union([v.literal("today"), EntryDateSchema]) })),
    async (c) => {
      const today = c.var.today();
      const { date: asked } = c.req.valid("param");
      const date = asked === "today" ? today : asked;
      return c.json({ date, today, ...(await readEntry(c.env.DB, date)) }, 200);
    },
  )
  .put(
    "/entries/:date",
    vValidator("param", v.object({ date: EntryDateSchema })),
    vValidator("json", SaveSchema),
    async (c) => {
      const { date } = c.req.valid("param");
      if (date > c.var.today()) {
        return c.json({ error: "later than today" as const }, 422);
      }
      const save = c.req.valid("json");
      // Not in the schema: its 400 would make the page reload, and the text would stay unsaved.
      if (!isWithinBodyLimit(save.body)) {
        return c.json({ error: "too long" as const }, 413);
      }
      const outcome = await saveEntry(c.env.DB, date, save);
      return outcome.saved ? c.json({ saved: true as const }, 200) : c.json(outcome.refusedBy, 409);
    },
  )
  .get(
    "/dates",
    vValidator("query", v.object({ from: EntryDateSchema, to: EntryDateSchema })),
    async (c) => {
      const { from, to } = c.req.valid("query");
      return c.json(await datesWithEntry(c.env.DB, from, to), 200);
    },
  )
  .post("/search", vValidator("json", SearchSchema), async (c) => {
    const { text, before } = c.req.valid("json");
    return c.json(await searchEntries(c.env.DB, text, before), 200);
  });

export type Api = typeof app;
