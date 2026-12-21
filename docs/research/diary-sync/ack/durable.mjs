// write: edits without end, saving the text of each acknowledgement; the server is killed
// meanwhile, so nothing is saved by the last client leaving.
// check (after a restart): a fresh document syncs and must hold every acknowledged edit.
import { readFileSync, writeFileSync } from "node:fs";
import { Doc } from "yjs";
import { ackUntilCovered, connect, covers, pause, vector } from "./common.mjs";

const [phase, file = "durable.json"] = process.argv.slice(2);
if (phase === "write") {
  const room = `durable-${Date.now()}`;
  const doc = new Doc();
  const { synced } = connect(room, doc);
  await synced;
  const text = doc.getText("body");
  // Keeps editing and records the text of every acknowledgement, so the kill lands while
  // acknowledged edits are recent.
  for (let i = 1; ; i++) {
    text.insert(Math.floor(Math.random() * (text.length + 1)), "雨。");
    await pause(2);
    if (i % 25 === 0) {
      const local = vector(doc);
      if ((await ackUntilCovered(room, local, 1)) !== Infinity) {
        writeFileSync(file, JSON.stringify({ room, acked: [...local], at: Date.now() }));
      }
    }
  }
} else {
  const { room, acked, at } = JSON.parse(readFileSync(file, "utf8"));
  const doc = new Doc();
  const { provider, synced } = connect(room, doc);
  await synced;
  const kept = covers(vector(doc), new Map(acked));
  const [[, ackedClock]] = acked;
  const storedClock = vector(doc).get(acked[0][0]) ?? 0;
  console.log(
    `durable check after kill: every acknowledged edit kept ${kept} (acknowledged ${ackedClock}, stored ${storedClock}, last ack ${Date.now() - at} ms before this check)`,
  );
  provider.destroy();
}
process.exit(0);
