// y-durableobjects behind Hono, with the stored acknowledgement as an RPC method.
import { Hono } from "hono";
import { YDurableObjects, yRoute } from "y-durableobjects";
import { encodeStateVector } from "yjs";

// With flushInterval 0, each update is written to SQLite in a microtask, before the Durable
// Object takes its next event, and the output gate holds every reply until the write is durable.
// So the vector in memory is the stored one.
export class EntryDocument extends YDurableObjects {
  constructor(state, env) {
    super(state, env, { flushInterval: 0 });
  }

  storedVector() {
    return Array.from(encodeStateVector(this.doc));
  }
}

// The default flushInterval (1000 ms), kept as the control: its vector can claim updates that a
// crash loses.
export class BatchedDocument extends YDurableObjects {
  storedVector() {
    return Array.from(encodeStateVector(this.doc));
  }
}

const app = new Hono();
for (const [path, binding] of [
  ["/sync", "ENTRY"],
  ["/batched", "BATCHED"],
]) {
  app.get(`${path}/:id/stored`, async (c) =>
    c.json(await c.env[binding].getByName(c.req.param("id")).storedVector()),
  );
  app.route(
    path,
    yRoute((env) => env[binding]),
  );
}

export default {
  // yRoute reads the namespace from env, and this Worker's own classes are in ctx.exports.
  fetch(request, env, ctx) {
    const bindings = {
      ...env,
      ENTRY: ctx.exports.EntryDocument,
      BATCHED: ctx.exports.BatchedDocument,
    };
    return app.fetch(request, bindings, ctx);
  },
};
