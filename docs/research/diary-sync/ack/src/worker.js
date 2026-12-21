import { routePartykitRequest } from "partyserver";
import { YServer } from "y-partyserver";
import { applyUpdate, encodeStateAsUpdate, encodeStateVector } from "yjs";

class EntryDocument extends YServer {
  async onLoad() {
    const state = await this.ctx.storage.get("state");
    if (state) {
      applyUpdate(this.document, state);
    }
  }

  async onSave() {
    await this.ctx.storage.put("state", encodeStateAsUpdate(this.document));
  }

  // Stored acknowledgement. The state and its vector are taken in one synchronous step: a vector
  // read after the write could claim updates that arrived while the write was pending.
  onCustomMessage(connection, message) {
    void this.acknowledge(connection, JSON.parse(message).id);
  }

  async acknowledge(connection, id) {
    const state = encodeStateAsUpdate(this.document);
    const sv = encodeStateVector(this.document);
    await this.ctx.storage.put("state", state);
    this.sendCustomMessage(connection, JSON.stringify({ id, sv: Array.from(sv) }));
  }
}

export class Doc extends EntryDocument {}

export class HibDoc extends EntryDocument {
  static options = { hibernate: true };
}

// routePartykitRequest only routes to entries that are objects with idFromName, and this Worker's
// own classes come from ctx.exports as functions, so each is wrapped in a plain object.
const wrap = (ns) => ({
  idFromName: (name) => ns.idFromName(name),
  get: (id, options) => ns.get(id, options),
  getByName: (name) => ns.getByName(name),
});

let namespaces;

export default {
  async fetch(request, _env, ctx) {
    namespaces ??= { Doc: wrap(ctx.exports.Doc), HibDoc: wrap(ctx.exports.HibDoc) };
    return (
      (await routePartykitRequest(request, namespaces)) ??
      new Response("not found", { status: 404 })
    );
  },
};
