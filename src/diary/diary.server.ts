import type { Match, Refusal, Revision, SaveInput, SaveOutcome } from "./types";

export const MATCHES_PER_PAGE = 50;

// Not the 2 MB that D1 stores in a row: the row also names the versions it replaced.
export const MAX_BODY_BYTES = 1_000_000;

// Not a few: each pause in the typing is one.
const VERSIONS_REMEMBERED = 1000;

const SNIPPET_BEFORE_MATCH = 20;
const SNIPPET_LENGTH = 80;

const encoder = new TextEncoder();

export const isTooLong = (body: string) => encoder.encode(body).length > MAX_BODY_BYTES;

export async function readEntry(db: D1Database, date: string): Promise<Revision> {
  const row = await db
    .prepare("SELECT body, version FROM entries WHERE date = ?1")
    .bind(date)
    .first<{ body: string; version: string }>();
  return row ?? { body: "", version: null };
}

export async function writeEntry(db: D1Database, save: SaveInput): Promise<SaveOutcome> {
  // Not deleted when blank: a stale page could save the deleted text as a new entry.
  const body = save.body.trim() === "" ? "" : save.body;
  const [write, current] = await db.batch<Omit<Refusal, "builtUpon"> & { builtUpon: number }>([
    db
      .prepare(
        `INSERT INTO entries (date, body, version) VALUES (?1, ?2, ?3)
         ON CONFLICT (date) DO UPDATE SET
           body = excluded.body,
           version = excluded.version,
           earlier = CASE
             WHEN entries.version = excluded.version THEN entries.earlier
             ELSE json_insert(
               CASE
                 WHEN json_array_length(entries.earlier) < ${VERSIONS_REMEMBERED} THEN entries.earlier
                 ELSE json_remove(entries.earlier, '$[0]')
               END,
               '$[#]',
               entries.version
             )
           END
         WHERE entries.version = excluded.version
            OR entries.version IN (SELECT value FROM json_each(?4))`,
      )
      .bind(save.date, body, save.version, JSON.stringify(save.replaces)),
    db
      .prepare(
        `SELECT body, version, ?2 IN (SELECT value FROM json_each(earlier)) AS builtUpon
         FROM entries WHERE date = ?1`,
      )
      .bind(save.date, save.version),
  ]);
  const row = current?.results[0];
  if (write === undefined || row === undefined) {
    throw new Error(`D1 did not say what became of the save of ${save.date}`);
  }
  return write.meta.changes === 0
    ? { saved: false, refusal: { ...row, builtUpon: row.builtUpon === 1 } }
    : { saved: true };
}

export async function datesWithText(
  db: D1Database,
  range: { from: string; to: string },
): Promise<Array<string>> {
  const { results } = await db
    .prepare("SELECT date FROM entries WHERE date BETWEEN ?1 AND ?2 AND body <> '' ORDER BY date")
    .bind(range.from, range.to)
    .all<{ date: string }>();
  return results.map(({ date }) => date);
}

export async function searchEntries(
  db: D1Database,
  { text, before }: { text: string; before?: string | undefined },
): Promise<{ matches: Array<Match>; more: boolean }> {
  const { results } = await db
    .prepare(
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
}
