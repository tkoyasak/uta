CREATE TABLE entries (
  date TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  version TEXT NOT NULL,
  -- The versions that this one replaced, oldest first, as a JSON array. Last, because SQLite reads
  -- a row from its start, and only a refused save needs it.
  earlier TEXT NOT NULL DEFAULT '[]'
) STRICT;
