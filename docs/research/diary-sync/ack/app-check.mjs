// Checks the app's /sync server, not the prototype in this folder. Start the app with
// `vpr dev --port 5191`, then run `node app-check.mjs <path to the local D1 .sqlite file>`.
import { execFileSync } from "node:child_process";
import { Doc } from "yjs";
import { ackUntilCovered, connect, host, pause, vector } from "./common.mjs";

const db = process.argv[2];
const sql = (query) => execFileSync("sqlite3", ["-json", db, query], { encoding: "utf8" }).trim();
const rows = (query) => JSON.parse(sql(query) || "[]");
const status = async (path, init) => (await fetch(`http://${host}${path}`, init)).status;
const shift = (days) =>
  new Date(Date.now() + 9 * 3600e3 + days * 86_400e3).toISOString().slice(0, 10);
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "ok  " : "FAIL"} ${name} ${detail}`);

// Dates the Durable Objects have never seen, so each starts empty.
const base = 1 + Math.floor(Math.random() * 27);
const seeded = `2025-01-${String(base).padStart(2, "0")}`;
const typed = `2025-02-${String(base).padStart(2, "0")}`;

check("rooms is refused", (await status("/sync/rooms/stored")) === 404);
check("an impossible day is refused", (await status("/sync/2026-02-29/stored")) === 404);
check("the day after tomorrow is refused", (await status(`/sync/${shift(2)}/stored`)) === 404);
check("tomorrow is accepted", (await status(`/sync/${shift(1)}/stored`)) === 200);
const opened = await new Promise((resolve) => {
  const socket = new WebSocket(`ws://${host}/sync/rooms`);
  socket.addEventListener("open", () => resolve(true));
  socket.addEventListener("error", () => resolve(false));
});
check("a socket to a refused date is refused", !opened);
check(
  "an oversized device version is refused",
  (await status(`/sync/${typed}/versions`, { method: "POST", body: "あ".repeat(200_001) })) === 400,
);

// Seeding: a legacy D1 body appears once, for the first device and for a second one.
sql(`delete from entries where date = '${seeded}'`);
sql(
  `insert into entries values ('${seeded}', '朝は雨。', '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z')`,
);
const first = new Doc();
const a = connect(seeded, first);
await a.synced;
const second = new Doc();
const b = connect(seeded, second);
await b.synced;
check("the legacy body is seeded", first.getText("body").toString() === "朝は雨。");
check("a second device sees it once", second.getText("body").toString() === "朝は雨。");

// Bursts, each acknowledged through /stored.
const doc = new Doc();
const t = connect(typed, doc);
await t.synced;
const text = doc.getText("body");
let never = 0;
for (let i = 0; i < 100; i++) {
  for (let k = 0; k <= i % 7; k++) {
    text.insert(Math.floor(Math.random() * (text.length + 1)), "あ。");
  }
  if ((await ackUntilCovered(typed, vector(doc))) === Infinity) {
    never++;
  }
}
check("every burst is acknowledged", never === 0, `never ${never}`);

await pause(3000);
const [entry] = rows(`select body from entries where date = '${typed}'`);
check(
  "the alarm writes the entry to D1",
  entry?.body === text.toString(),
  `${entry?.body.length}/${text.length}`,
);
const beforeClose = rows(`select source from entry_versions where date = '${typed}'`);
check(
  "the first write records a server version",
  beforeClose.length === 1,
  JSON.stringify(beforeClose),
);

text.insert(0, "日曜。");
await ackUntilCovered(typed, vector(doc));
t.provider.destroy();
await pause(1500);
const versions = rows(
  `select body, source from entry_versions where date = '${typed}' order by id`,
);
check(
  "closing the last socket records the newest body",
  versions.length === 2 && versions[1].body === text.toString() && versions[1].source === "server",
  JSON.stringify(versions.map((v) => [v.source, v.body.length])),
);
const [closed] = rows(`select body from entries where date = '${typed}'`);
check("closing the last socket writes the entry", closed?.body === text.toString());

// Clearing the body deletes the entry row.
first.getText("body").delete(0, first.getText("body").length);
await pause(3000);
check(
  "a blank body deletes the entry",
  rows(`select 1 from entries where date = '${seeded}'`).length === 0,
);
a.provider.destroy();
b.provider.destroy();

console.log(results.join("\n"));
process.exit(results.some((line) => line.startsWith("FAIL")) ? 1 : 0);
