// One Durable Object per date that speaks the y-websocket protocol through y-protocols.
import { DurableObject } from "cloudflare:workers";
import { createDecoder, readVarUint } from "lib0/decoding";
import { createEncoder, length, toUint8Array, writeVarUint } from "lib0/encoding";
import { readSyncMessage, writeSyncStep1, writeUpdate } from "y-protocols/sync";
import { Doc, applyUpdate, encodeStateAsUpdate, encodeStateVector } from "yjs";

const messageSync = 0;
const compactAfter = 500;

const syncMessage = (write) => {
  const encoder = createEncoder();
  writeVarUint(encoder, messageSync);
  write(encoder);
  return encoder;
};

export class EntryDocument extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const { sql } = ctx.storage;
    sql.exec("create table if not exists updates (id integer primary key, data blob not null)");
    this.doc = new Doc();
    for (const row of sql.exec("select data from updates order by id")) {
      applyUpdate(this.doc, new Uint8Array(row.data));
    }
    // Every update is stored synchronously before anything else runs. The output gate holds
    // every reply until that write is durable, so the in-memory state vector is the stored one,
    // and the vector a reply carries never claims an update that a crash could lose.
    this.doc.on("update", (update, origin) => {
      sql.exec("insert into updates (data) values (?)", update);
      if (sql.exec("select count(*) as n from updates").one().n > compactAfter) {
        ctx.storage.transactionSync(() => {
          sql.exec("delete from updates");
          sql.exec("insert into updates (data) values (?)", encodeStateAsUpdate(this.doc));
        });
      }
      const message = toUint8Array(syncMessage((encoder) => writeUpdate(encoder, update)));
      for (const socket of ctx.getWebSockets()) {
        if (socket !== origin) {
          socket.send(message);
        }
      }
    });
  }

  fetch(request) {
    if (new URL(request.url).pathname.endsWith("/stored")) {
      return Response.json(Array.from(encodeStateVector(this.doc)));
    }
    const [client, server] = Object.values(new globalThis.WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.send(toUint8Array(syncMessage((encoder) => writeSyncStep1(encoder, this.doc))));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, message) {
    if (typeof message === "string") {
      return;
    }
    const decoder = createDecoder(new Uint8Array(message));
    // Awareness (cursors of other users) has no use with one author, so only sync is handled.
    if (readVarUint(decoder) !== messageSync) {
      return;
    }
    const reply = syncMessage((encoder) => readSyncMessage(decoder, encoder, this.doc, socket));
    if (length(reply) > 1) {
      socket.send(toUint8Array(reply));
    }
  }
}

export default {
  fetch(request, _env, ctx) {
    const match = /^\/sync\/([\w-]+)(?:\/stored)?$/.exec(new URL(request.url).pathname);
    if (!match) {
      return new Response("not found", { status: 404 });
    }
    return ctx.exports.EntryDocument.getByName(match[1]).fetch(request);
  },
};
