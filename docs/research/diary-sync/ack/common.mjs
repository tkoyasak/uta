import { WebsocketProvider } from "y-websocket";
import { decodeStateVector, encodeStateVector } from "yjs";

export const host = process.env.HOST ?? "localhost:5191";
export const path = process.env.SYNC_PATH ?? "sync";
export const vector = (doc) => decodeStateVector(encodeStateVector(doc));
export const covers = (server, local) =>
  [...local].every(([client, clock]) => (server.get(client) ?? 0) >= clock);
export const stored = async (room) => {
  const response = await fetch(`http://${host}/${path}/${room}/stored`);
  const pairs = decodeStateVector(Uint8Array.from(await response.json()));
  return pairs;
};
export const pause = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
export const connect = (room, doc) => {
  const provider = new WebsocketProvider(`ws://${host}/${path}`, room, doc, {
    WebSocketPolyfill: WebSocket,
    disableBc: true,
  });
  const synced = new Promise((resolve) => {
    provider.on("sync", (isSynced) => {
      if (isSynced) {
        resolve();
      }
    });
  });
  return { provider, synced };
};
// Asks for the stored vector until it covers the local one, and returns how many asks it took.
export const ackUntilCovered = async (room, local, limit = 50) => {
  for (let ask = 1; ask <= limit; ask++) {
    if (covers(await stored(room), local)) {
      return ask;
    }
    await pause(10);
  }
  return Infinity;
};
