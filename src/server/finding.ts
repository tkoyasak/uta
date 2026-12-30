import * as v from "valibot";
import type { Match, Matches } from "../shared/match";
import { DateSchema } from "./entries";

const MATCHES_PER_PAGE = 50;
const SNIPPET_BEFORE_MATCH = 20;
const SNIPPET_LENGTH = 80;

export const MonthSchema = v.pipe(v.string(), v.regex(/^\d{4}-\d{2}$/));

export const SearchSchema = v.object({
  text: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  before: v.optional(DateSchema),
});

export async function datesWithText(db: D1Database, month: string): Promise<Array<string>> {
  const { results } = await db
    .prepare("SELECT date FROM texts WHERE date BETWEEN ?1 AND ?2 AND body <> '' ORDER BY date")
    .bind(`${month}-01`, `${month}-31`)
    .all<{ date: string }>();
  return results.map(({ date }) => date);
}

export async function searchEntries(
  db: D1Database,
  { text, before }: v.InferOutput<typeof SearchSchema>,
): Promise<Matches> {
  const { results } = await db
    .prepare(
      // Not LIKE: it gives % and _ in the text a meaning, and D1 refuses patterns over 50 bytes.
      `SELECT date, substr(body, max(1, at - ${SNIPPET_BEFORE_MATCH}), ${SNIPPET_LENGTH}) AS snippet
       FROM (SELECT date, body, instr(lower(body), lower(?1)) AS at FROM texts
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
}
