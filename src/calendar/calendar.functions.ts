import { createServerFn } from "@tanstack/solid-start";
import { env } from "cloudflare:workers";
import * as v from "valibot";

const MonthSchema = v.pipe(v.string(), v.regex(/^\d{4}-\d{2}$/));

export const findDates = createServerFn({ method: "GET" })
  .validator(v.object({ month: MonthSchema }))
  .handler(async ({ data: { month } }) => {
    const { results } = await env.DB.prepare(
      "SELECT date FROM entries WHERE date BETWEEN ?1 AND ?2 AND body <> '' ORDER BY date",
    )
      .bind(`${month}-01`, `${month}-31`)
      .all<{ date: string }>();
    return results.map(({ date }) => date);
  });
