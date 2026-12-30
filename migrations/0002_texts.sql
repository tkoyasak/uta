-- Not in place of `entries`: after a rollback, the app from before goes on with that table.
CREATE TABLE texts (
  date TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  version TEXT NOT NULL
) STRICT;

-- Not '{}': any save would then count as written by somebody who has seen this text.
INSERT INTO texts SELECT date, body, '{"00000000-0000-4000-8000-000000000000":1}' FROM entries;
