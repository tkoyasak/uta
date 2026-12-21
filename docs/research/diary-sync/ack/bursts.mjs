// Bursts of edits, each followed at once by an HTTP request for the stored vector. The request
// travels apart from the socket, so it may arrive first; that only means asking again.
import { Doc } from "yjs";
import { ackUntilCovered, connect, vector } from "./common.mjs";

const rounds = Number(process.argv[2] ?? 300);
const room = `bursts-${Date.now()}`;
const doc = new Doc();
const { provider, synced } = connect(room, doc);
await synced;
const text = doc.getText("body");
let first = 0;
let retried = 0;
let never = 0;
for (let i = 0; i < rounds; i++) {
  for (let k = 0; k <= i % 7; k++) {
    text.insert(Math.floor(Math.random() * (text.length + 1)), "あ。");
  }
  const asks = await ackUntilCovered(room, vector(doc));
  if (asks === 1) {
    first++;
  } else if (asks === Infinity) {
    never++;
  } else {
    retried++;
  }
}
console.log(
  `bursts: ${rounds} acks, covered on the first ask ${first}, after asking again ${retried}, never ${never}`,
);
provider.destroy();
process.exit(0);
