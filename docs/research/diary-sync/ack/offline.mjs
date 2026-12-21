// Edits made before connecting, as offline, then acks as soon as the provider reports synced.
// Control: an edit made after disconnecting must never be covered.
import { Doc } from "yjs";
import { ackUntilCovered, connect, covers, pause, stored, vector } from "./common.mjs";

const runs = Number(process.argv[2] ?? 50);
let covered = 0;
let controlCovered = 0;
for (let r = 0; r < runs; r++) {
  const room = `offline-${Date.now()}-${r}`;
  const doc = new Doc();
  for (let k = 0; k < 20; k++) {
    doc.getText("body").insert(0, "電車。");
  }
  const { provider, synced } = connect(room, doc);
  await synced;
  if ((await ackUntilCovered(room, vector(doc))) !== Infinity) {
    covered++;
  }
  provider.disconnect();
  doc.getText("body").insert(0, "切断後。");
  await pause(20);
  if (covers(await stored(room), vector(doc))) {
    controlCovered++;
  }
  provider.destroy();
}
console.log(
  `offline: ${runs} reconnects, acks covered the offline edits ${covered}, control covered ${controlCovered}`,
);
process.exit(0);
