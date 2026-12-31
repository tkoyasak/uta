import * as v from "valibot";
import { DateSchema, todayInTokyo } from "../lib/date";
import { isBlank, NOTHING, TextSchema } from "./text";
import type { Text } from "./text";

// Not the 2 MB that D1 stores in a row: the row also holds the version.
export const MAX_BODY_BYTES = 1_000_000;

export const SaveSchema = v.object({
  date: v.pipe(
    DateSchema,
    v.check((date) => date <= todayInTokyo()),
  ),
  text: v.object({ ...TextSchema.entries, body: v.pipe(v.string(), v.maxBytes(MAX_BODY_BYTES)) }),
});

interface Row {
  body: string;
  version: string;
}

const select = (db: D1Database, date: string) =>
  db.prepare("SELECT body, version FROM entries WHERE date = ?1").bind(date);

const textIn = (row: Row | null | undefined): Text =>
  row ? v.parse(TextSchema, { ...row, version: JSON.parse(row.version) as unknown }) : NOTHING;

// Not in the handlers of `text.functions.ts`: the tests run these on SQLite, without TanStack.
export const load = async (db: D1Database, date: string): Promise<Text> =>
  textIn(await select(db, date).first<Row>());

// Not loaded and compared with `includes` here: of two saves at a time, both could pass.
export async function save(db: D1Database, date: string, { body, version }: Text): Promise<Text> {
  const [, now] = await db.batch<Row>([
    db
      .prepare(
        `INSERT INTO entries (date, body, version) VALUES (?1, ?2, ?3)
         ON CONFLICT (date) DO UPDATE SET body = excluded.body, version = excluded.version
         WHERE NOT EXISTS (
           SELECT 1 FROM json_each(entries.version) AS has
           WHERE has.value > coalesce(excluded.version ->> has.key, 0)
         )`,
      )
      // Not deleted when blank: without its version, an older save could still bring the text back.
      .bind(date, isBlank(body) ? "" : body, JSON.stringify(version)),
    select(db, date),
  ]);
  return textIn(now?.results[0]);
}
