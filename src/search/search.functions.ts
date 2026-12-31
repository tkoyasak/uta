import { createServerFn } from "@tanstack/solid-start";
import { env } from "cloudflare:workers";
import * as v from "valibot";
import { DateSchema } from "../lib/date";

const MATCHES_PER_PAGE = 50;
const SNIPPET_BEFORE_MATCH = 20;
const SNIPPET_LENGTH = 80;

export interface Match {
  date: string;
  snippet: string;
}

export interface Matches {
  matches: Array<Match>;
  more: boolean;
}

const SearchSchema = v.object({
  text: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  before: v.optional(DateSchema),
});

// Not GET: the searched text would end up in logs with the URL.
export const findEntries = createServerFn({ method: "POST" })
  .validator(SearchSchema)
  .handler(async ({ data: { text, before } }): Promise<Matches> => {
    const { results } = await env.DB.prepare(
      // Not LIKE: it gives % and _ in the text a meaning, and D1 refuses patterns over 50 bytes.
      `SELECT date, substr(body, max(1, at - ${SNIPPET_BEFORE_MATCH}), ${SNIPPET_LENGTH}) AS snippet
       FROM (SELECT date, body, instr(lower(body), lower(?1)) AS at FROM entries
             WHERE ?2 IS NULL OR date < ?2)
       WHERE at > 0 ORDER BY date DESC LIMIT ${MATCHES_PER_PAGE + 1}`,
    )
      .bind(text, before ?? null)
      .all<Match>();
    return {
      matches: results
        .slice(0, MATCHES_PER_PAGE)
        .map(({ date, snippet }) => ({ date, snippet: snippet.replaceAll(/\s+/g, " ").trim() })),
      more: results.length > MATCHES_PER_PAGE,
    };
  });
