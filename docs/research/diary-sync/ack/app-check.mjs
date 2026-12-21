import { execFileSync } from "node:child_process";
import { request } from "node:http";
import { decodeSnapshot, Doc, encodeStateAsUpdate, snapshotContainsUpdate } from "yjs";
import { connect, host, pause } from "./common.mjs";

const db = process.argv[2];
if (db === undefined) {
  console.error(
    "usage: node app-check.mjs <local D1 .sqlite file with entry_versions>, with the app on `vpr dev --port 5191`",
  );
  process.exit(2);
}
const sql = (query) => execFileSync("sqlite3", ["-json", db, query], { encoding: "utf8" }).trim();
const rows = (query) => JSON.parse(sql(query) || "[]");
const status = async (path, init) => (await fetch(`http://${host}${path}`, init)).status;
const shift = (days) =>
  new Date(Date.now() + 9 * 3600e3 + days * 86_400e3).toISOString().slice(0, 10);
const isStored = async (date, doc) => {
  const stored = await (await fetch(`http://${host}/sync/${date}/stored`)).json();
  return snapshotContainsUpdate(decodeSnapshot(Uint8Array.from(stored)), encodeStateAsUpdate(doc));
};
const ackUntilStored = async (date, doc) => {
  for (let ask = 0; ask < 50; ask++) {
    if (await isStored(date, doc)) {
      return true;
    }
    await pause(10);
  }
  return false;
};
const upgradeStatus = (path, headers) =>
  new Promise((resolve) => {
    const upgrade = request(`http://${host}${path}`, {
      headers: {
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
        ...headers,
      },
    });
    upgrade.on("upgrade", (_response, socket) => {
      socket.destroy();
      resolve(101);
    });
    upgrade.on("response", (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    upgrade.end();
  });
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "ok  " : "FAIL"} ${name} ${detail}`);

// Durable Objects keep their documents across runs, so each run draws days from a thousand years.
const firstDay = Date.UTC(1000, 0, 1) + Math.floor(Math.random() * 365_000) * 86_400e3;
const seeded = new Date(firstDay).toISOString().slice(0, 10);
const typed = new Date(firstDay + 86_400e3).toISOString().slice(0, 10);
const crossSite = { "sec-fetch-site": "cross-site", origin: "https://evil.example" };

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
  "a cross-site version is refused",
  (await status(`/sync/${typed}/versions`, { method: "POST", body: "x", headers: crossSite })) ===
    403,
);
check("a cross-site socket is refused", (await upgradeStatus(`/sync/${typed}`, crossSite)) === 403);
check(
  "a same-origin socket is accepted",
  (await upgradeStatus(`/sync/${typed}`, { origin: `http://${host}` })) === 101,
);
check(
  "an oversized device version is refused",
  (await status(`/sync/${typed}/versions`, { method: "POST", body: "あ".repeat(200_001) })) === 400,
);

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

const doc = new Doc();
const t = connect(typed, doc);
await t.synced;
const text = doc.getText("body");
let never = 0;
for (let i = 0; i < 100; i++) {
  for (let k = 0; k <= i % 7; k++) {
    text.insert(Math.floor(Math.random() * (text.length + 1)), "あ。");
  }
  if (!(await ackUntilStored(typed, doc))) {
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

t.provider.disconnect();
text.delete(0, 2);
check("an offline deletion is not stored", !(await isStored(typed, doc)));
t.provider.connect();
check("the deletion is stored once the device reconnects", await ackUntilStored(typed, doc));

text.insert(0, "日曜。");
await ackUntilStored(typed, doc);
t.provider.destroy();
await pause(1500);
const versions = rows(
  `select body, source from entry_versions where date = '${typed}' order by id`,
);
check(
  "closing the last socket records the newest body",
  versions.at(-1)?.body === text.toString() && versions.at(-1)?.source === "server",
  JSON.stringify(versions.map((v) => [v.source, v.body.length])),
);
const [closed] = rows(`select body from entries where date = '${typed}'`);
check("closing the last socket writes the entry", closed?.body === text.toString());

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
