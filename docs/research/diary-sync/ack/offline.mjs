// Edits made before connecting, as offline, then an ack request as soon as the provider reports
// synced. Counts acks whose state vector already covers the offline edits.
import YProvider from "y-partyserver/provider";
import { Doc, decodeStateVector, encodeStateVector } from "yjs";

const [host, party, runs = "50"] = process.argv.slice(2);
const covers = (server, local) =>
  [...local].every(([client, clock]) => (server.get(client) ?? 0) >= clock);
let covered = 0;
for (let r = 0; r < Number(runs); r++) {
  const doc = new Doc();
  for (let k = 0; k < 20; k++) {
    doc.getText("body").insert(0, "電車。");
  }
  const local = decodeStateVector(encodeStateVector(doc));
  const provider = new YProvider(host, `offline-${Date.now()}-${r}`, doc, {
    party,
    WebSocketPolyfill: WebSocket,
    disableBc: true,
  });
  const reply = new Promise((resolve) => {
    provider.on("custom-message", (message) => resolve(JSON.parse(message)));
  });
  await new Promise((resolve) => {
    provider.on("synced", (synced) => {
      if (synced) {
        resolve();
      }
    });
  });
  provider.sendMessage(JSON.stringify({ id: r }));
  if (covers(decodeStateVector(Uint8Array.from((await reply).sv)), local)) {
    covered++;
  }
  provider.destroy();
}
console.log(`${party}: ${runs} reconnects, ${covered} acks covered the offline edits`);
process.exit(0);
