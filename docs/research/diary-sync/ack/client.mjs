// Sends bursts of edits, each followed by an ack request, and counts acks whose state vector
// misses an edit sent before the request. CONTROL=1 adds an edit after each request and counts it
// as sent before, so every ack should then miss one.
import YProvider from "y-partyserver/provider";
import { Doc, decodeStateVector, encodeStateVector } from "yjs";

const [host, party, rounds = "300"] = process.argv.slice(2);
const total = Number(rounds);
const pause = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
const covers = (server, local) =>
  [...local].every(([client, clock]) => (server.get(client) ?? 0) >= clock);

const doc = new Doc();
const provider = new YProvider(host, `room-${Date.now()}`, doc, {
  party,
  WebSocketPolyfill: WebSocket,
  disableBc: true,
});
await new Promise((resolve) => {
  provider.on("synced", (synced) => {
    if (synced) {
      resolve();
    }
  });
});
const text = doc.getText("body");
const expected = new Map();
let missing = 0;
let answered = 0;
provider.on("custom-message", (message) => {
  const { id, sv } = JSON.parse(message);
  if (!covers(decodeStateVector(Uint8Array.from(sv)), expected.get(id))) {
    missing++;
  }
  answered++;
});
for (let i = 0; i < total; i++) {
  for (let k = 0; k <= i % 7; k++) {
    text.insert(Math.floor(Math.random() * (text.length + 1)), "あ。");
  }
  expected.set(i, decodeStateVector(encodeStateVector(doc)));
  provider.sendMessage(JSON.stringify({ id: i }));
  if (process.env.CONTROL) {
    text.insert(0, "後。");
    expected.set(i, decodeStateVector(encodeStateVector(doc)));
  }
  if (i % 50 === 0) {
    await pause(0);
  }
}
while (answered < total) {
  await pause(20);
}
console.log(`${party}: ${total} acks, ${missing} missing an edit sent before the request`);
provider.destroy();
process.exit(0);
