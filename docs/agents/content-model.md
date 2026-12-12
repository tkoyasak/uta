# Content model

Terms are defined in [glossary.md](glossary.md).

## Entry

- At most one entry per entry date; the date is the primary key.
- The body is stored verbatim and never rendered in the first version.
- Saving overwrites the body. There is no edit history; D1 Time Travel is the
  only recovery path.
- Saving an empty (whitespace-only) body deletes the entry.

## Dates

- "Today" is computed on the server in the fixed time zone `Asia/Tokyo`,
  regardless of where the device is.
- There is no day-boundary offset: midnight in `Asia/Tokyo` starts a new day.
  To file a late-night entry under the previous day, pick that day in the
  calendar.
- Future dates are invalid: they cannot be opened, picked or saved.
- The entry date is chosen by the user (calendar); it defaults to today.
