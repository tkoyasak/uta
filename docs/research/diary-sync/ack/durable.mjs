// write: edits until acked, then saves the acked text. check (after restarting the server): a
// fresh document syncs and must hold every acked edit.
import { readFileSync, writeFileSync } from "node:fs";
import { Doc } from "yjs";
import { ackUntilCovered, connect, vector } from "./common.mjs";

const [phase, file = "durable.json"] = process.argv.slice(2);
if (phase === "write") {
  const room = `durable-${Date.now()}`;
  const doc = new Doc();
  const { provider, synced } = connect(room, doc);
  await synced;
  const text = doc.getText("body");
  for (let i = 0; i < 1200; i++) {
    text.insert(Math.floor(Math.random() * (text.length + 1)), "雨。");
  }
  const asks = await ackUntilCovered(room, vector(doc));
  writeFileSync(file, JSON.stringify({ room, text: text.toString(), acked: asks !== Infinity }));
  console.log(`durable write: 1200 edits, acked ${asks !== Infinity}`);
  provider.destroy();
} else {
  const { room, text } = JSON.parse(readFileSync(file, "utf8"));
  const doc = new Doc();
  const { provider, synced } = connect(room, doc);
  await synced;
  console.log(
    `durable check after restart: text equal ${doc.getText("body").toString() === text}, length ${doc.getText("body").length}`,
  );
  provider.destroy();
}
process.exit(0);
