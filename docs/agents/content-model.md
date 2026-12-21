# Content model

Terms are defined in [glossary.md](glossary.md).

## Entry

- At most one entry per entry date; the date is the primary key.
- The body is stored verbatim and never rendered in the first version.
- The entry document is the source of truth. Its Durable Object writes the
  body to D1's `entries` about 2 s after an edit, and a whitespace-only body
  deletes the row.
- Past bodies go to `entry_versions` (see the glossary's Version). Nothing in
  the UI reads them yet.

## Search

Body search is a full scan with `instr(body, :query) > 0` (see
`search_entries.sql`). One user and one entry per day keep the table near 3,650
rows after ten years, so no index is needed. The alternatives fail on D1:

- FTS5: any FTS5 virtual table blocks D1's database export, and its default
  tokenizer cannot split Japanese.
- FTS5 trigram: misses queries under 3 characters, such as 今日 or 映画.
- `LIKE`: D1 caps a pattern at 50 bytes, which is 16 Japanese characters inside
  `%…%`, and `%` and `_` need escaping.

## Dates

- "Today" is computed on the server in the fixed time zone `Asia/Tokyo`,
  regardless of where the device is.
- There is no day-boundary offset: midnight in `Asia/Tokyo` starts a new day.
  To file a late-night entry under the previous day, pick that day in the
  calendar.
- Future dates are invalid: they cannot be opened, picked or saved.
- The entry date is chosen by the user (calendar); it defaults to today.
