/** An entry as the table holds it, or an empty one for a date never saved. */
export interface StoredEntry {
  body: string;
  /** `null` until the date is saved for the first time. */
  version: string | null;
}

export interface Save {
  body: string;
  version: string;
  /** Every version that `body` is known to build on. */
  replaces: Array<string>;
}

/** The entry that refused a save. */
export interface Refusal {
  body: string;
  version: string;
  /** Whether the save had been stored before, and other text has replaced it since. */
  builtUpon: boolean;
}

/** Whether a save was stored, or else the entry that refused it. */
export type SaveOutcome = { saved: true } | { saved: false; refusedBy: Refusal };

export interface Match {
  date: string;
  /** The text around the first match, on one line. */
  snippet: string;
}

/** The most matches that one answer of the search holds. */
export const MATCHES_PER_PAGE = 50;

/**
 * The longest body that is stored, in bytes of UTF-8: about 330,000 Japanese characters. D1 stores
 * at most 2 MB in a row, and the row also names up to 1,000 earlier versions.
 */
export const MAX_BODY_BYTES = 1_000_000;

const encoder = new TextEncoder();

/** Whether `body` is at most `MAX_BODY_BYTES` long. */
export function isWithinBodyLimit(body: string): boolean {
  // One unit of UTF-16 takes at most 3 bytes of UTF-8, so a short body needs no encoding.
  return body.length * 3 <= MAX_BODY_BYTES || encoder.encode(body).length <= MAX_BODY_BYTES;
}

/** How many earlier versions a row keeps. Not a few: each pause in the typing is one. */
const EARLIER_VERSIONS_KEPT = 1000;

/** How many characters of a search's snippet come before the match, and how many it has in all. */
const SNIPPET_BEFORE_MATCH = 20;
const SNIPPET_LENGTH = 80;

export async function readEntry(db: D1Database, date: string): Promise<StoredEntry> {
  const row = await db
    .prepare("SELECT body, version FROM entries WHERE date = ?1")
    .bind(date)
    .first<{ body: string; version: string }>();
  return row ?? { body: "", version: null };
}

export async function saveEntry(
  db: D1Database,
  date: string,
  { body, version, replaces }: Save,
): Promise<SaveOutcome> {
  // Not deleted when blank: a stale page could save the deleted text as a new entry.
  const stored = body.trim() === "" ? "" : body;
  const [write, current] = await db.batch<{ body: string; version: string; builtUpon: number }>([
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
                 WHEN json_array_length(entries.earlier) < ${EARLIER_VERSIONS_KEPT} THEN entries.earlier
                 ELSE json_remove(entries.earlier, '$[0]')
               END,
               '$[#]',
               entries.version
             )
           END
         WHERE entries.version = excluded.version
            OR entries.version IN (SELECT value FROM json_each(?4))`,
      )
      .bind(date, stored, version, JSON.stringify(replaces)),
    db
      .prepare(
        `SELECT body, version, ?2 IN (SELECT value FROM json_each(earlier)) AS builtUpon
         FROM entries WHERE date = ?1`,
      )
      .bind(date, version),
  ]);
  if (write === undefined || current === undefined) {
    throw new Error("D1 answered fewer statements than it was sent");
  }
  if (write.meta.changes !== 0) {
    return { saved: true };
  }
  // Nothing changed, so a row stopped the write, and the same batch read it.
  const [row] = current.results;
  if (row === undefined) {
    throw new Error(`The save of ${date} was refused, but no row holds the date`);
  }
  return { saved: false, refusedBy: { ...row, builtUpon: row.builtUpon === 1 } };
}

export async function datesWithEntry(
  db: D1Database,
  from: string,
  to: string,
): Promise<Array<string>> {
  const { results } = await db
    .prepare("SELECT date FROM entries WHERE date BETWEEN ?1 AND ?2 AND body <> '' ORDER BY date")
    .bind(from, to)
    .all<{ date: string }>();
  return results.map(({ date }) => date);
}

/** Matches newest first, `MATCHES_PER_PAGE` at most, all of them earlier than `before`. */
export async function searchEntries(
  db: D1Database,
  text: string,
  before: string | undefined,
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
