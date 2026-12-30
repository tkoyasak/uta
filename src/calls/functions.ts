import { createServerFn } from "@tanstack/solid-start";
import { env } from "cloudflare:workers";
import * as v from "valibot";
import { DateSchema, load, save, SaveSchema } from "../server/entries";
import { datesWithText, MonthSchema, searchEntries, SearchSchema } from "../server/finding";

export const loadText = createServerFn({ method: "GET" })
  .validator(v.object({ date: DateSchema }))
  .handler(({ data }) => load(env.DB, data.date));

export const saveText = createServerFn({ method: "POST" })
  .validator(SaveSchema)
  .handler(({ data }) => save(env.DB, data.date, data.text));

export const findDates = createServerFn({ method: "GET" })
  .validator(v.object({ month: MonthSchema }))
  .handler(({ data }) => datesWithText(env.DB, data.month));

// Not GET: the searched text would end up in logs with the URL.
export const findEntries = createServerFn({ method: "POST" })
  .validator(SearchSchema)
  .handler(({ data }) => searchEntries(env.DB, data));
