/** Each item upgrades the tables by one version. Add to the end and never change one that was deployed. */
const UPGRADES = [
  `CREATE TABLE documents (date TEXT PRIMARY KEY, state BLOB NOT NULL) STRICT;
   CREATE TABLE entries (date TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT;
   CREATE TABLE history (
     id INTEGER PRIMARY KEY,
     date TEXT NOT NULL,
     saved_at TEXT NOT NULL,
     reason TEXT NOT NULL,
     body TEXT NOT NULL
   ) STRICT;
   CREATE INDEX history_by_date ON history (date, saved_at);`,
];

export function upgradeTables(storage: DurableObjectStorage): void {
  const { sql } = storage;
  storage.transactionSync(() => {
    sql.exec("CREATE TABLE IF NOT EXISTS tables_version (version INTEGER NOT NULL) STRICT");
    const [row] = sql.exec<{ version: number }>("SELECT version FROM tables_version").toArray();
    if (row === undefined) {
      sql.exec("INSERT INTO tables_version VALUES (0)");
    }
    for (const upgrade of UPGRADES.slice(row?.version ?? 0)) {
      sql.exec(upgrade);
    }
    sql.exec("UPDATE tables_version SET version = ?", UPGRADES.length);
  });
}
