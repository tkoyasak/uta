// How a Y.Doc that a device or the server creates on its own merges with the server's copy.
import { Doc, applyUpdate, encodeStateAsUpdate } from "yjs";
const sync = (a, b) => {
  applyUpdate(a, encodeStateAsUpdate(b));
  applyUpdate(b, encodeStateAsUpdate(a));
};
// A device with no local copy of a date types into a fresh Y.Doc offline, then syncs.
const server = new Doc();
server.getText("body").insert(0, "朝は晴れ。夜は雨。");
const device = new Doc();
device.getText("body").insert(0, "電車で書いた。");
sync(server, device);
console.log("fresh doc on a device:  ", JSON.stringify(server.getText("body").toString()));
// The server seeds a body, a client syncs and edits, the server loses its state and seeds again.
const seed = (fixed) => {
  const d = new Doc();
  if (fixed) {
    d.clientID = 0;
  }
  d.getText("body").insert(0, "朝は晴れ。");
  return d;
};
for (const fixed of [false, true]) {
  const client = new Doc();
  applyUpdate(client, encodeStateAsUpdate(seed(fixed)));
  client.getText("body").insert(5, "夜は雨。");
  const again = seed(fixed);
  sync(again, client);
  console.log(
    fixed ? "seeded twice, clientID 0:" : "seeded twice, random ID:",
    JSON.stringify(again.getText("body").toString()),
  );
}
