import type { SearchReply, SearchRequest } from "../src/entities/entries/protocol";

const PAGE = 50;
/** Shown on one line cut at the right edge: a long lead-in would push the match off a phone screen. */
const LEAD = 4;
const REST = 40;

interface Row extends Record<string, SqlStorageValue> {
  date: string;
  snippet: string;
  /** Whether the body goes on before and after the snippet, as 0 or 1. */
  starts: number;
  ends: number;
}

/**
 * Not FTS5, which finds nothing shorter than its three-character pieces, and not LIKE, in which `%` and `_` are special.
 * SQLite counts characters and not UTF-16 units, so a snippet cut here never splits one such as 𠮷.
 */
const QUERY = `
  WITH found AS (
    SELECT date, body, instr(lower(body), lower(?1)) AS at
    FROM entries
    WHERE date < ?2 AND at > 0
    ORDER BY date DESC
    LIMIT ?3
  )
  SELECT date,
    substr(body, max(at - ${LEAD}, 1), min(at - 1, ${LEAD}) + length(?1) + ${REST}) AS snippet,
    at - ${LEAD} > 1 AS starts,
    at - 1 + length(?1) + ${REST} < length(body) AS ends
  FROM found
  ORDER BY date DESC`;

/** Finds the text as it is typed, in any case for English letters, newest first. */
export function search(sql: SqlStorage, { text, before }: SearchRequest): SearchReply {
  // One more than a page, to learn whether there is another.
  const rows = sql.exec<Row>(QUERY, text, before ?? "9999-99-99", PAGE + 1).toArray();
  return {
    hits: rows.slice(0, PAGE).map(({ date, snippet, starts, ends }) => ({
      date,
      snippet: `${starts ? "…" : ""}${snippet.replaceAll(/\s+/g, " ").trim()}${ends ? "…" : ""}`,
    })),
    hasMore: rows.length > PAGE,
  };
}
