import { createServerFn } from "@tanstack/solid-start";
import { env } from "cloudflare:workers";
import * as v from "valibot";
import { DateSchema } from "../lib/date";
import { load, save, SaveSchema } from "./text.server";

export const loadText = createServerFn({ method: "GET" })
  .validator(v.object({ date: DateSchema }))
  .handler(({ data }) => load(env.DB, data.date));

export const saveText = createServerFn({ method: "POST" })
  .validator(SaveSchema)
  .handler(({ data }) => save(env.DB, data.date, data.text));
