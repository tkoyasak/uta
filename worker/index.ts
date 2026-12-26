import { DurableObject } from "cloudflare:workers";
import { sValidator } from "@hono/standard-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import {
  array,
  check,
  literal,
  maxLength,
  minLength,
  object,
  optional,
  pipe,
  string,
  union,
  uuid,
} from "valibot";
import { dateInTokyo, isEntryDate } from "../shared/date";
import { datesWithEntry, readEntry, saveEntry, searchEntries } from "./entries";

const EntryDate = pipe(string(), check(isEntryDate, "Not a date"));
const Version = pipe(string(), uuid());

const Save = object({ body: string(), version: Version, replaces: array(Version) });
const Search = object({
  text: pipe(string(), minLength(1), maxLength(200)),
  before: optional(EntryDate),
});

const guard = createMiddleware(async (c, next) => {
  c.header("cache-control", "no-store");
  // A browser sets this header itself, so a page on another website cannot leave it out or change it.
  if (c.req.header("sec-fetch-site") !== "same-origin") {
    return c.text("Only Uta's own page may use this API", 403);
  }
  await next();
  return undefined;
});

const app = new Hono<{ Bindings: Env }>()
  .basePath("/api")
  .use(guard)
  .get(
    "/entries/:date",
    sValidator("param", object({ date: union([literal("today"), EntryDate]) })),
    async (c) => {
      const today = dateInTokyo(new Date());
      const { date: asked } = c.req.valid("param");
      const date = asked === "today" ? today : asked;
      return c.json({ date, today, ...(await readEntry(c.env.DB, date)) }, 200);
    },
  )
  .put(
    "/entries/:date",
    sValidator("param", object({ date: EntryDate })),
    sValidator("json", Save),
    async (c) => {
      const { date } = c.req.valid("param");
      if (date > dateInTokyo(new Date())) {
        return c.json({ error: "later than today" as const }, 422);
      }
      const refusedBy = await saveEntry(c.env.DB, date, c.req.valid("json"));
      return refusedBy === undefined
        ? c.json({ saved: true as const }, 200)
        : c.json(refusedBy, 409);
    },
  )
  .get("/dates", sValidator("query", object({ from: EntryDate, to: EntryDate })), async (c) => {
    const { from, to } = c.req.valid("query");
    return c.json(await datesWithEntry(c.env.DB, from, to), 200);
  })
  .post("/search", sValidator("json", Search), async (c) => {
    const { text, before } = c.req.valid("json");
    return c.json(await searchEntries(c.env.DB, text, before), 200);
  });

/** Holds the diary of the app before this one until the owner has it deleted. */
export class Diary extends DurableObject {}

export type Api = typeof app;

export default app;
