import { DatabaseSync } from "node:sqlite";
import type { SQLInputValue } from "node:sqlite";
import { Diary } from "../../worker/diary";

/** The real Durable Object class on Node's SQLite, so that thousands of runs take seconds. */
export function diaryOnNode() {
  const database = new DatabaseSync(":memory:");
  const exec = (query: string, ...values: Array<SQLInputValue>) => {
    if (values.length === 0 && !query.startsWith("SELECT")) {
      database.exec(query);
      return { toArray: () => [], one: () => undefined };
    }
    const rows = database.prepare(query).all(...values);
    return { toArray: () => rows, one: () => rows[0] };
  };
  const transactionSync = (run: () => void) => {
    database.exec("BEGIN");
    try {
      run();
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  };
  const storage = { sql: { exec }, transactionSync };
  // @ts-expect-error -- only the parts of the storage that Diary uses
  const diary = new Diary({ storage }, {});
  return { diary, database };
}
